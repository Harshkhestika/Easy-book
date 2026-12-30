import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import express from 'express';
import multer from 'multer';
import { z } from 'zod';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import { buildCsvBuffer, buildExcelBuffer, buildPdfBuffer } from '../../utils/exportBuffers.js';
import {
  authenticateSuperAdmin,
  PLATFORM_AD_MEDIA_DIR,
  recordPlatformAudit,
  requireSaPermission,
  resolveDateRangeFilter,
  resolvePlatformFilePath
} from './superAdmin.middleware.js';

const router = express.Router();

const ALLOWED_AD_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'video/mp4',
  'video/webm'
]);

const adMediaUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => {
      if (!fs.existsSync(PLATFORM_AD_MEDIA_DIR)) fs.mkdirSync(PLATFORM_AD_MEDIA_DIR, { recursive: true });
      cb(null, PLATFORM_AD_MEDIA_DIR);
    },
    filename: (_req, file, cb) => {
      const clean = path.basename(file.originalname || 'ad-media').replace(/[^a-zA-Z0-9._-]/g, '_');
      cb(null, `${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${clean}`);
    }
  }),
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_AD_MIMES.has(file.mimetype)) {
      return cb(new AppError('Unsupported media type. Allowed: JPG, JPEG, PNG, WebP, MP4, WebM', 400, 'SA_INVALID_AD_MEDIA'));
    }
    cb(null, true);
  }
});

function validateSafeUrl(url) {
  if (!url) return null;
  const trimmed = String(url).trim();
  if (!trimmed) return null;
  if (/^(javascript|data|vbscript):/i.test(trimmed)) {
    throw new AppError('Unsafe destination URL scheme rejected', 400, 'SA_UNSAFE_URL');
  }
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return trimmed;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  throw new AppError('Destination URL must start with /, http://, or https://', 400, 'SA_INVALID_URL');
}

function mapLegacyMediaType(adType) {
  if (adType === 'VIDEO' || adType === 'VIDEO_TEXT') return 'VIDEO';
  if (adType === 'IMAGE' || adType === 'IMAGE_TEXT') return 'IMAGE';
  if (adType === 'TEXT' || adType === 'ANNOUNCEMENT') return 'TEXT';
  if (adType === 'PROMO_BANNER') return 'BANNER';
  return 'PROMO_CARD';
}

async function syncAdLifecycle() {
  const now = new Date();
  const [activated, expired] = await Promise.all([
    prisma.platformAdvertisement.updateMany({
      where: { status: 'SCHEDULED', startDate: { lte: now }, OR: [{ endDate: null }, { endDate: { gt: now } }] },
      data: { status: 'ACTIVE' }
    }),
    prisma.platformAdvertisement.updateMany({
      where: { status: { in: ['ACTIVE', 'SCHEDULED'] }, endDate: { not: null, lt: now } },
      data: { status: 'EXPIRED' }
    })
  ]);
  return { activatedCount: activated.count, expiredCount: expired.count };
}

// ============================================================================
// PUBLIC ENDPOINTS (Tracking, Leads, Media Stream, Live Portal Ads, Public AdSense)
// ============================================================================

router.post('/public/track', async (req, res, next) => {
  try {
    const body = z.object({
      visitorSessionId: z.string().min(4).max(120).optional(),
      pagePath: z.string().max(240).optional().default('/'),
      referrer: z.string().max(300).optional().nullable(),
      utmSource: z.string().max(100).optional().nullable(),
      utmCampaign: z.string().max(100).optional().nullable(),
      deviceType: z.enum(['DESKTOP', 'MOBILE', 'TABLET']).optional()
    }).parse(req.body || {});

    const sessionId = body.visitorSessionId || crypto.createHash('sha256').update(`${req.ip}-${req.headers['user-agent'] || ''}`).digest('hex').slice(0, 24);
    const existingSession = await prisma.publicWebsiteVisit.findFirst({ where: { visitorSessionId: sessionId } });
    const ua = String(req.headers['user-agent'] || '');
    const inferredDevice = body.deviceType || (/mobile/i.test(ua) ? 'MOBILE' : /tablet|ipad/i.test(ua) ? 'TABLET' : 'DESKTOP');

    await prisma.publicWebsiteVisit.create({
      data: {
        visitorSessionId: sessionId,
        visitorIp: req.ip || null,
        pagePath: body.pagePath || '/',
        referrer: body.referrer || null,
        utmSource: body.utmSource || null,
        utmCampaign: body.utmCampaign || null,
        userAgent: ua.slice(0, 240) || null,
        deviceType: inferredDevice,
        isUnique: !existingSession
      }
    });
    res.status(201).json({ ok: true, visitorSessionId: sessionId });
  } catch (err) {
    next(err);
  }
});

router.post('/public/lead', async (req, res, next) => {
  try {
    const body = z.object({
      leadType: z.enum(['DEMO_REQUEST', 'CONTACT', 'NEWSLETTER', 'CALLBACK', 'PRICING_INQUIRY']).default('DEMO_REQUEST'),
      portalInterest: z.enum(['ALL', 'CA_AUDIT', 'WAREHOUSE_ERP', 'BILLNITI', 'PUBLIC_WEBSITE']).default('ALL'),
      name: z.string().min(1).max(160).default('Website Visitor'),
      email: z.string().email(),
      mobile: z.string().max(30).optional().nullable(),
      companyName: z.string().max(160).optional().nullable(),
      businessType: z.string().max(120).optional().nullable(),
      message: z.string().max(2000).optional().nullable(),
      sourcePage: z.string().max(200).optional().default('/'),
      campaignName: z.string().max(120).optional().nullable()
    }).parse(req.body);

    const lead = await prisma.publicWebsiteLead.create({
      data: { ...body, email: body.email.trim().toLowerCase() }
    });

    await prisma.platformNotification.create({
      data: {
        portalKey: 'PUBLIC_WEBSITE',
        targetType: 'SUPER_ADMIN',
        title: `New ${body.leadType.replace(/_/g, ' ')}: ${lead.name}`,
        message: `${lead.name} (${lead.email}) submitted a ${body.leadType.toLowerCase()} for ${body.portalInterest}.`,
        category: 'SYSTEM',
        severity: 'INFO',
        actionUrl: '/super-admin/database-portal/PUBLIC_WEBSITE'
      }
    }).catch(() => {});

    res.status(201).json({ lead });
  } catch (err) {
    next(err);
  }
});

// Stream uploaded image/video media safely from disk storage
router.get('/public/ad-media/:id', async (req, res, next) => {
  try {
    const media = await prisma.advertisementMedia.findFirst({
      where: { OR: [{ id: req.params.id }, { storageKey: req.params.id }] }
    });
    if (!media) return res.status(404).json({ message: 'Media not found' });
    const fullPath = resolvePlatformFilePath(PLATFORM_AD_MEDIA_DIR, media.storageKey);
    if (!fullPath || !fs.existsSync(fullPath)) return res.status(404).json({ message: 'Media binary missing' });
    res.setHeader('Content-Type', media.mimeType);
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.sendFile(fullPath);
  } catch (err) {
    next(err);
  }
});

// Live Active Internal Ads for Portals & Homepage
router.get('/public/ads', async (req, res, next) => {
  try {
    await syncAdLifecycle();
    const portalKey = String(req.query.portal || 'PUBLIC_WEBSITE').toUpperCase();
    const placement = req.query.placement ? String(req.query.placement).toUpperCase() : null;
    const sessionKey = req.query.sessionKey ? String(req.query.sessionKey) : null;
    const now = new Date();

    const [allAds, globalAdSetting, adsenseCfg] = await Promise.all([
      prisma.platformAdvertisement.findMany({
        where: {
          status: 'ACTIVE',
          startDate: { lte: now },
          OR: [{ endDate: null }, { endDate: { gte: now } }]
        },
        include: { campaign: { select: { id: true, name: true, status: true } } },
        orderBy: [{ priority: 'asc' }, { createdAt: 'desc' }]
      }),
      prisma.platformSetting.findUnique({ where: { key: 'ad_rotation_config' } }),
      // Google AdSense strictly restricted to eligible PUBLIC_WEBSITE pages only (never inside logged-in portal panels)
      portalKey === 'PUBLIC_WEBSITE'
        ? prisma.platformAdSenseConfig.findUnique({ where: { portalKey: 'PUBLIC_WEBSITE' } })
        : Promise.resolve(null)
    ]);

    const filtered = [];
    for (const ad of allAds) {
      if (ad.campaign && ad.campaign.status !== 'ACTIVE') continue;
      const portals = Array.isArray(ad.portalKeysJson) ? ad.portalKeysJson : [];
      const portalMatch = portals.includes(portalKey) || portals.includes('ALL');
      if (!portalMatch) continue;

      const placements = Array.isArray(ad.placementsJson) && ad.placementsJson.length
        ? ad.placementsJson
        : [ad.placement];
      const placementMatch = !placement || placements.includes(placement) || (placement === 'HOMEPAGE' && placements.includes('HOMEPAGE_PROMO'));
      if (!placementMatch) continue;

      const maxImp = Number(ad.styleJson?.maxImpressionsPerUser || 0);
      if (sessionKey && maxImp > 0) {
        const userImp = await prisma.advertisementEvent.count({
          where: { advertisementId: ad.id, sessionKey, eventType: 'IMPRESSION' }
        });
        if (userImp >= maxImp) continue;
      }
      filtered.push(ad);
    }

    const rotCfg = globalAdSetting?.valueJson || {};
    const rotationSeconds = rotCfg.defaultRotationSeconds || filtered[0]?.rotationSeconds || 5;

    res.json({
      portalKey,
      rotationSeconds,
      displayConfig: {
        autoRotate: rotCfg.autoRotate ?? true,
        manualNav: rotCfg.manualNav ?? true,
        showArrows: rotCfg.showArrows ?? true,
        showIndicators: rotCfg.showIndicators ?? true,
        pauseOnHover: rotCfg.pauseOnHover ?? true
      },
      ads: filtered,
      adsense: portalKey === 'PUBLIC_WEBSITE' && adsenseCfg?.isEnabled
        ? { publisherId: adsenseCfg.publisherId, adUnits: adsenseCfg.adUnitsJson, verificationStatus: adsenseCfg.verificationStatus }
        : null
    });
  } catch (err) {
    next(err);
  }
});

// Accurate Impression / Click / Offer Redemption Tracking (No view->click inflation & session deduped)
router.post('/public/ads/:id/event', async (req, res, next) => {
  try {
    const body = z.object({
      type: z.enum(['IMPRESSION', 'CLICK', 'REDEMPTION']).default('IMPRESSION'),
      portalKey: z.string().optional().default('PUBLIC_WEBSITE'),
      placement: z.string().optional().default('DASHBOARD'),
      sessionKey: z.string().optional(),
      deviceType: z.enum(['DESKTOP', 'MOBILE', 'TABLET']).optional()
    }).parse(req.body || {});

    const existing = await prisma.platformAdvertisement.findUnique({ where: { id: req.params.id } });
    if (!existing) return res.status(404).json({ message: 'Ad not found' });

    const sKey = body.sessionKey || crypto.createHash('sha256').update(`${req.ip}-${req.headers['user-agent'] || ''}`).digest('hex').slice(0, 24);
    const ua = String(req.headers['user-agent'] || '');
    const device = body.deviceType || (/mobile/i.test(ua) ? 'MOBILE' : /tablet|ipad/i.test(ua) ? 'TABLET' : 'DESKTOP');

    const priorSame = await prisma.advertisementEvent.findFirst({
      where: { advertisementId: existing.id, sessionKey: sKey, eventType: body.type }
    });
    const isUnique = !priorSame;

    // Prevent duplicate rapid clicks or duplicate session impressions within 30s
    if (priorSame && Date.now() - new Date(priorSame.createdAt).getTime() < 30000) {
      return res.json({ ok: true, deduplicated: true, impressions: existing.impressions, clicks: existing.clicks, uniqueClicks: existing.uniqueClicks });
    }

    const [, updated] = await prisma.$transaction([
      prisma.advertisementEvent.create({
        data: {
          advertisementId: existing.id,
          portalKey: String(body.portalKey).toUpperCase(),
          placement: String(body.placement).toUpperCase(),
          eventType: body.type,
          sessionKey: sKey,
          deviceType: device,
          isUnique
        }
      }),
      prisma.platformAdvertisement.update({
        where: { id: existing.id },
        data: body.type === 'IMPRESSION'
          ? { impressions: { increment: 1 } }
          : body.type === 'CLICK'
            ? { clicks: { increment: 1 }, ...(isUnique ? { uniqueClicks: { increment: 1 } } : {}) }
            : {}
      })
    ]);

    res.json({ ok: true, isUnique, impressions: updated.impressions, clicks: updated.clicks, uniqueClicks: updated.uniqueClicks });
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// PROTECTED SUPER ADMIN ROUTES — COMPLETE AD CONTROL CENTER
// ============================================================================

router.get('/leads', authenticateSuperAdmin, requireSaPermission('Database', 'view'), async (req, res, next) => {
  try {
    const { leadType = 'ALL', status = 'ALL', search = '', range = 'all', fromDate, toDate } = req.query;
    const dateFilter = resolveDateRangeFilter(String(range), fromDate, toDate);
    const where = {
      ...(leadType !== 'ALL' ? { leadType: String(leadType) } : {}),
      ...(status !== 'ALL' ? { status: String(status) } : {}),
      ...(dateFilter ? { createdAt: dateFilter } : {}),
      ...(search ? {
        OR: [
          { name: { contains: String(search), mode: 'insensitive' } },
          { email: { contains: String(search), mode: 'insensitive' } },
          { companyName: { contains: String(search), mode: 'insensitive' } }
        ]
      } : {})
    };
    const [leads, visitsCount, uniqueVisitsCount] = await Promise.all([
      prisma.publicWebsiteLead.findMany({ where, orderBy: { createdAt: 'desc' }, take: 200 }),
      prisma.publicWebsiteVisit.count(dateFilter ? { where: { visitedAt: dateFilter } } : undefined),
      prisma.publicWebsiteVisit.count({ where: { isUnique: true, ...(dateFilter ? { visitedAt: dateFilter } : {}) } })
    ]);
    res.json({ leads, traffic: { pageViews: visitsCount, uniqueVisitors: uniqueVisitsCount } });
  } catch (err) {
    next(err);
  }
});

router.patch('/leads/:id', authenticateSuperAdmin, requireSaPermission('Database', 'edit'), async (req, res, next) => {
  try {
    const body = z.object({
      status: z.enum(['NEW', 'CONTACTED', 'QUALIFIED', 'CONVERTED', 'ARCHIVED']).optional(),
      notes: z.string().optional().nullable()
    }).parse(req.body);
    const updated = await prisma.publicWebsiteLead.update({ where: { id: req.params.id }, data: body });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

// Dashboard, Portal Summary Cards, Campaigns, Media Stats & Rotation Settings
router.get('/ads', authenticateSuperAdmin, requireSaPermission('Ads', 'view'), async (req, res, next) => {
  try {
    await syncAdLifecycle();
    const portalKey = req.query.portal ? String(req.query.portal).toUpperCase() : 'ALL';
    const statusFilter = req.query.status ? String(req.query.status).toUpperCase() : 'ALL';

    const [ads, campaigns, offers, mediaFiles, adsenseConfigs, adsenseEarnings, rotationSetting] = await Promise.all([
      prisma.platformAdvertisement.findMany({
        include: { campaign: { select: { id: true, name: true, campaignCode: true, status: true } } },
        orderBy: [{ priority: 'asc' }, { createdAt: 'desc' }]
      }),
      prisma.advertisementCampaign.findMany({
        include: { _count: { select: { ads: true } } },
        orderBy: { createdAt: 'desc' }
      }),
      prisma.platformOffer.findMany({ where: { isActive: true }, orderBy: { createdAt: 'desc' } }),
      prisma.advertisementMedia.findMany({ orderBy: { createdAt: 'desc' } }),
      prisma.platformAdSenseConfig.findMany({ orderBy: { portalKey: 'asc' } }),
      prisma.platformAdSenseEarning.findMany({ orderBy: { periodDate: 'desc' } }),
      prisma.platformSetting.findUnique({ where: { key: 'ad_rotation_config' } })
    ]);

    const portalCards = ['CA_AUDIT', 'WAREHOUSE_ERP', 'BILLNITI', 'PUBLIC_WEBSITE'].map((pk) => {
      const pAds = ads.filter((a) => Array.isArray(a.portalKeysJson) && (a.portalKeysJson.includes(pk) || a.portalKeysJson.includes('ALL')));
      const imps = pAds.reduce((s, a) => s + a.impressions, 0);
      const clks = pAds.reduce((s, a) => s + a.clicks, 0);
      return {
        portalKey: pk,
        totalAds: pAds.length,
        activeAds: pAds.filter((a) => a.status === 'ACTIVE').length,
        scheduledAds: pAds.filter((a) => a.status === 'SCHEDULED').length,
        expiredAds: pAds.filter((a) => a.status === 'EXPIRED').length,
        impressions: imps,
        clicks: clks,
        ctr: imps > 0 ? Number(((clks / imps) * 100).toFixed(2)) : 0,
        activeOffers: offers.filter((o) => o.portalKey === pk || o.portalKey === 'ALL').length
      };
    });

    const filteredAds = ads.filter((a) => {
      const pOk = portalKey === 'ALL' || (Array.isArray(a.portalKeysJson) && (a.portalKeysJson.includes(portalKey) || a.portalKeysJson.includes('ALL')));
      const sOk = statusFilter === 'ALL' || a.status === statusFilter;
      return pOk && sOk;
    });

    const mediaStats = {
      totalBytes: mediaFiles.reduce((s, m) => s + (m.fileSize || 0), 0),
      imageBytes: mediaFiles.filter((m) => m.mediaKind === 'IMAGE' || m.mediaKind === 'THUMBNAIL').reduce((s, m) => s + (m.fileSize || 0), 0),
      videoBytes: mediaFiles.filter((m) => m.mediaKind === 'VIDEO').reduce((s, m) => s + (m.fileSize || 0), 0),
      activeCount: mediaFiles.filter((m) => m.status === 'ACTIVE').length,
      archivedCount: mediaFiles.filter((m) => m.status === 'ARCHIVED').length
    };

    res.json({
      ads: filteredAds,
      allCount: ads.length,
      portalCards,
      campaigns,
      offers,
      mediaFiles,
      mediaStats,
      adsenseConfigs,
      adsenseEarningsSummary: {
        estimated: adsenseEarnings.reduce((s, e) => s + e.estimatedEarnings, 0),
        finalised: adsenseEarnings.reduce((s, e) => s + e.finalisedEarnings, 0),
        received: adsenseEarnings.reduce((s, e) => s + e.payoutReceived, 0),
        pending: adsenseEarnings.reduce((s, e) => s + e.pendingPayout, 0)
      },
      rotationConfig: rotationSetting?.valueJson || {
        defaultRotationSeconds: 5,
        autoRotate: true,
        manualNav: true,
        showArrows: true,
        showIndicators: true,
        pauseOnHover: true
      }
    });
  } catch (err) {
    next(err);
  }
});

router.put('/ads/rotation-config', authenticateSuperAdmin, requireSaPermission('Ads', 'edit'), async (req, res, next) => {
  try {
    const body = z.object({
      defaultRotationSeconds: z.coerce.number().int().min(1).max(120),
      autoRotate: z.boolean().default(true),
      manualNav: z.boolean().default(true),
      showArrows: z.boolean().default(true),
      showIndicators: z.boolean().default(true),
      pauseOnHover: z.boolean().default(true)
    }).parse(req.body);

    const saved = await prisma.platformSetting.upsert({
      where: { key: 'ad_rotation_config' },
      update: { valueJson: body, updatedByAdminId: req.superAdmin.accountType === 'SUPER_ADMIN' ? req.superAdmin.id : null },
      create: { key: 'ad_rotation_config', category: 'ADS', valueJson: body }
    });

    await recordPlatformAudit(prisma, {
      actorAdminId: req.superAdmin.id,
      actorName: req.superAdmin.fullName,
      portalKey: 'SUPER_ADMIN',
      moduleKey: 'ADS',
      action: 'AD_DISPLAY_ROTATION_UPDATED',
      detailsJson: body,
      ipAddress: req.ip
    });

    res.json(saved.valueJson);
  } catch (err) {
    next(err);
  }
});

router.post('/ads/process-lifecycle', authenticateSuperAdmin, requireSaPermission('Ads', 'edit'), async (_req, res, next) => {
  try {
    const result = await syncAdLifecycle();
    res.json(result);
  } catch (err) {
    next(err);
  }
});

// Upload Ad Image / Video / Thumbnail cleanly to disk storage
router.post('/ads/media/upload', authenticateSuperAdmin, requireSaPermission('Ads', 'uploadMedia'), adMediaUpload.single('file'), async (req, res, next) => {
  try {
    if (!req.file) throw new AppError('No media file uploaded', 400, 'SA_MEDIA_REQUIRED');
    const isVideo = req.file.mimetype.startsWith('video/');
    const mediaKind = req.body?.mediaKind || (isVideo ? 'VIDEO' : 'IMAGE');
    const storageKey = req.file.filename;

    const created = await prisma.advertisementMedia.create({
      data: {
        fileName: req.file.originalname,
        mediaKind,
        mimeType: req.file.mimetype,
        fileSize: req.file.size,
        storageKey,
        publicUrl: `/api/v1/super-admin/public/ad-media/${storageKey}`,
        altText: req.body?.altText || null,
        durationSec: req.body?.durationSec ? Number(req.body.durationSec) : null,
        uploadedByName: req.superAdmin.fullName
      }
    });

    await recordPlatformAudit(prisma, {
      actorAdminId: req.superAdmin.id,
      actorName: req.superAdmin.fullName,
      portalKey: 'SUPER_ADMIN',
      moduleKey: 'ADS',
      action: 'AD_MEDIA_UPLOADED',
      targetType: 'AdvertisementMedia',
      targetId: created.id,
      detailsJson: { fileName: created.fileName, mediaKind, size: created.fileSize },
      ipAddress: req.ip
    });

    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

router.patch('/ads/media/:id/archive', authenticateSuperAdmin, requireSaPermission('Ads', 'edit'), async (req, res, next) => {
  try {
    const existing = await prisma.advertisementMedia.findUnique({ where: { id: req.params.id } });
    if (!existing) throw new AppError('Media not found', 404, 'SA_MEDIA_NOT_FOUND');
    const updated = await prisma.advertisementMedia.update({
      where: { id: existing.id },
      data: { status: existing.status === 'ACTIVE' ? 'ARCHIVED' : 'ACTIVE' }
    });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

router.delete('/ads/media/:id', authenticateSuperAdmin, requireSaPermission('Ads', 'delete'), async (req, res, next) => {
  try {
    const media = await prisma.advertisementMedia.findUnique({ where: { id: req.params.id } });
    if (!media) throw new AppError('Media not found', 404, 'SA_MEDIA_NOT_FOUND');

    const activeRef = await prisma.platformAdvertisement.findFirst({
      where: {
        status: { in: ['ACTIVE', 'SCHEDULED'] },
        OR: [
          { desktopMediaId: media.id },
          { mobileMediaId: media.id },
          { videoMediaId: media.id },
          { thumbnailMediaId: media.id },
          { mediaUrl: media.publicUrl },
          { mobileMediaUrl: media.publicUrl },
          { thumbnailUrl: media.publicUrl }
        ]
      }
    });
    if (activeRef) {
      throw new AppError(`Cannot delete media still used by active advertisement "${activeRef.title}" (${activeRef.adCode})`, 409, 'AD_MEDIA_IN_USE');
    }

    const fullPath = resolvePlatformFilePath(PLATFORM_AD_MEDIA_DIR, media.storageKey);
    if (fullPath && fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
    await prisma.advertisementMedia.delete({ where: { id: media.id } });
    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
});

// Create Advertisement (12 types, multi-portal, multi-placement, optional offer, button toggle)
router.post('/ads', authenticateSuperAdmin, requireSaPermission('Ads', 'create'), async (req, res, next) => {
  try {
    const body = z.object({
      name: z.string().min(2),
      campaignId: z.string().optional().nullable(),
      portalKeys: z.array(z.string()).min(1).default(['PUBLIC_WEBSITE']),
      placements: z.array(z.string()).optional(),
      placement: z.string().optional(),
      adType: z.string().default('PROMO_CARD'),
      mediaType: z.string().optional(),
      mediaUrl: z.string().optional().nullable(),
      mobileMediaUrl: z.string().optional().nullable(),
      thumbnailUrl: z.string().optional().nullable(),
      desktopMediaId: z.string().optional().nullable(),
      mobileMediaId: z.string().optional().nullable(),
      videoMediaId: z.string().optional().nullable(),
      thumbnailMediaId: z.string().optional().nullable(),
      title: z.string().min(2),
      description: z.string().optional().nullable(),
      showButton: z.boolean().default(true),
      ctaText: z.string().default('Learn More'),
      buttonStyle: z.enum(['PRIMARY', 'DARK', 'OUTLINE', 'GOLD']).default('PRIMARY'),
      buttonColor: z.string().default('#12B8A6'),
      destinationUrl: z.string().optional().nullable(),
      openInNewTab: z.boolean().default(false),
      bannerClickable: z.boolean().default(false),
      offerJson: z.record(z.any()).optional().default({}),
      styleJson: z.record(z.any()).optional().default({}),
      priority: z.coerce.number().int().min(1).default(1),
      rotationSeconds: z.coerce.number().int().min(1).max(300).default(5),
      displayFrequency: z.string().default('ALWAYS'),
      startDate: z.string().optional(),
      endDate: z.string().optional().nullable(),
      status: z.enum(['DRAFT', 'SCHEDULED', 'ACTIVE', 'PAUSED', 'EXPIRED', 'ARCHIVED']).default('ACTIVE')
    }).parse(req.body);

    if (body.status === 'ACTIVE' && req.superAdmin.accountType === 'EMPLOYEE') {
      const canPub = Boolean(req.superAdmin.permissionsMatrix?.Ads?.publish ?? req.superAdmin.permissionsMatrix?.Ads?.approve);
      if (!canPub) throw new AppError('Missing Ads -> publish permission', 403, 'SA_PERMISSION_DENIED');
    }

    const safeDest = validateSafeUrl(body.destinationUrl);
    const placementsList = body.placements?.length ? body.placements : [body.placement || 'DASHBOARD'];
    const primaryPlacement = placementsList[0];
    const resolvedMediaType = body.mediaType || mapLegacyMediaType(body.adType);
    const adCode = `AD-${Date.now().toString().slice(-6)}`;

    let linkedOfferId = null;
    if (body.offerJson?.couponCode) {
      const code = String(body.offerJson.couponCode).trim().toUpperCase();
      const existingOffer = await prisma.platformOffer.findUnique({ where: { offerCode: code } });
      if (existingOffer) {
        linkedOfferId = existingOffer.id;
      } else {
        const createdOffer = await prisma.platformOffer.create({
          data: {
            offerCode: code,
            name: body.offerJson.offerTitle || body.title,
            portalKey: body.portalKeys.length === 1 ? body.portalKeys[0] : 'ALL',
            offerType: body.offerJson.discountPct ? 'PERCENT_DISCOUNT' : body.offerJson.fixedDiscount ? 'FIXED_DISCOUNT' : 'PREMIUM_ACCESS',
            discountPct: body.offerJson.discountPct ? Number(body.offerJson.discountPct) : null,
            fixedDiscount: body.offerJson.fixedDiscount ? Number(body.offerJson.fixedDiscount) : null,
            description: body.offerJson.offerDescription || body.description || null,
            validFrom: body.offerJson.validFrom ? new Date(body.offerJson.validFrom) : new Date(),
            validUntil: body.offerJson.validUntil ? new Date(body.offerJson.validUntil) : null,
            createdByName: req.superAdmin.fullName
          }
        });
        linkedOfferId = createdOffer.id;
      }
    }

    const startDate = body.startDate ? new Date(body.startDate) : new Date();
    const endDate = body.endDate ? new Date(body.endDate) : null;
    const computedStatus = body.status === 'ACTIVE' && startDate > new Date() ? 'SCHEDULED' : body.status;

    const created = await prisma.platformAdvertisement.create({
      data: {
        adCode,
        name: body.name.trim(),
        campaignId: body.campaignId || null,
        portalKeysJson: body.portalKeys,
        placement: primaryPlacement,
        placementsJson: placementsList,
        adType: body.adType,
        mediaType: resolvedMediaType,
        mediaUrl: body.mediaUrl || null,
        mobileMediaUrl: body.mobileMediaUrl || null,
        thumbnailUrl: body.thumbnailUrl || null,
        desktopMediaId: body.desktopMediaId || null,
        mobileMediaId: body.mobileMediaId || null,
        videoMediaId: body.videoMediaId || null,
        thumbnailMediaId: body.thumbnailMediaId || null,
        title: body.title.trim(),
        description: body.description || null,
        showButton: body.showButton,
        ctaText: body.ctaText,
        buttonStyle: body.buttonStyle,
        buttonColor: body.buttonColor,
        destinationUrl: safeDest,
        openInNewTab: body.openInNewTab,
        bannerClickable: body.bannerClickable,
        offerId: linkedOfferId,
        offerJson: body.offerJson || {},
        styleJson: body.styleJson || {},
        priority: body.priority,
        rotationSeconds: body.rotationSeconds,
        displayFrequency: body.displayFrequency,
        startDate,
        endDate,
        status: computedStatus,
        createdByName: req.superAdmin.fullName
      }
    });

    await recordPlatformAudit(prisma, {
      actorAdminId: req.superAdmin.id,
      actorName: req.superAdmin.fullName,
      portalKey: body.portalKeys[0] || 'ALL',
      moduleKey: 'ADS',
      action: 'ADVERTISEMENT_CREATED',
      targetType: 'PlatformAdvertisement',
      targetId: created.id,
      ipAddress: req.ip
    });

    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

router.patch('/ads/:id', authenticateSuperAdmin, requireSaPermission('Ads', 'edit'), async (req, res, next) => {
  try {
    const existing = await prisma.platformAdvertisement.findUnique({ where: { id: req.params.id } });
    if (!existing) throw new AppError('Advertisement not found', 404, 'SA_AD_NOT_FOUND');

    const body = z.object({
      name: z.string().min(2).optional(),
      campaignId: z.string().optional().nullable(),
      portalKeys: z.array(z.string()).min(1).optional(),
      placements: z.array(z.string()).optional(),
      placement: z.string().optional(),
      adType: z.string().optional(),
      mediaType: z.string().optional(),
      mediaUrl: z.string().optional().nullable(),
      mobileMediaUrl: z.string().optional().nullable(),
      thumbnailUrl: z.string().optional().nullable(),
      title: z.string().min(2).optional(),
      description: z.string().optional().nullable(),
      showButton: z.boolean().optional(),
      ctaText: z.string().optional(),
      buttonStyle: z.enum(['PRIMARY', 'DARK', 'OUTLINE', 'GOLD']).optional(),
      buttonColor: z.string().optional(),
      destinationUrl: z.string().optional().nullable(),
      openInNewTab: z.boolean().optional(),
      bannerClickable: z.boolean().optional(),
      offerJson: z.record(z.any()).optional(),
      styleJson: z.record(z.any()).optional(),
      priority: z.coerce.number().int().min(1).optional(),
      rotationSeconds: z.coerce.number().int().min(1).max(300).optional(),
      startDate: z.string().optional(),
      endDate: z.string().optional().nullable(),
      status: z.enum(['DRAFT', 'SCHEDULED', 'ACTIVE', 'PAUSED', 'EXPIRED', 'ARCHIVED']).optional()
    }).parse(req.body);

    const data = { ...body };
    if (body.destinationUrl !== undefined) data.destinationUrl = validateSafeUrl(body.destinationUrl);
    if (body.portalKeys) { data.portalKeysJson = body.portalKeys; delete data.portalKeys; }
    if (body.placements) { data.placementsJson = body.placements; data.placement = body.placements[0] || existing.placement; delete data.placements; }
    if (body.startDate) data.startDate = new Date(body.startDate);
    if (body.endDate !== undefined) data.endDate = body.endDate ? new Date(body.endDate) : null;

    const updated = await prisma.platformAdvertisement.update({ where: { id: req.params.id }, data });
    await recordPlatformAudit(prisma, {
      actorAdminId: req.superAdmin.id,
      actorName: req.superAdmin.fullName,
      portalKey: 'SUPER_ADMIN',
      moduleKey: 'ADS',
      action: body.status ? `AD_STATUS_${body.status}` : 'ADVERTISEMENT_UPDATED',
      targetType: 'PlatformAdvertisement',
      targetId: updated.id,
      ipAddress: req.ip
    });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

router.post('/ads/:id/duplicate', authenticateSuperAdmin, requireSaPermission('Ads', 'create'), async (req, res, next) => {
  try {
    const src = await prisma.platformAdvertisement.findUnique({ where: { id: req.params.id } });
    if (!src) throw new AppError('Advertisement not found', 404, 'SA_AD_NOT_FOUND');
    const { id: _id, adCode: _c, impressions: _i, clicks: _cl, uniqueClicks: _uc, createdAt: _ca, updatedAt: _ua, ...rest } = src;
    const copy = await prisma.platformAdvertisement.create({
      data: {
        ...rest,
        adCode: `AD-${Date.now().toString().slice(-6)}`,
        name: `${src.name} (Copy)`,
        status: 'DRAFT',
        createdByName: req.superAdmin.fullName
      }
    });
    res.status(201).json(copy);
  } catch (err) {
    next(err);
  }
});

router.delete('/ads/:id', authenticateSuperAdmin, requireSaPermission('Ads', 'delete'), async (req, res, next) => {
  try {
    await prisma.platformAdvertisement.delete({ where: { id: req.params.id } });
    await recordPlatformAudit(prisma, {
      actorAdminId: req.superAdmin.id,
      actorName: req.superAdmin.fullName,
      portalKey: 'SUPER_ADMIN',
      moduleKey: 'ADS',
      action: 'ADVERTISEMENT_DELETED',
      targetType: 'PlatformAdvertisement',
      targetId: req.params.id,
      ipAddress: req.ip
    });
    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
});

// Campaigns CRUD
router.post('/ads/campaigns', authenticateSuperAdmin, requireSaPermission('Ads', 'manageCampaigns'), async (req, res, next) => {
  try {
    const body = z.object({
      name: z.string().min(2),
      description: z.string().optional().nullable(),
      targetPortals: z.array(z.string()).min(1).default(['PUBLIC_WEBSITE']),
      startDate: z.string().optional(),
      endDate: z.string().optional().nullable(),
      budget: z.coerce.number().min(0).default(0),
      status: z.enum(['DRAFT', 'ACTIVE', 'PAUSED', 'COMPLETED', 'ARCHIVED']).default('ACTIVE')
    }).parse(req.body);

    const created = await prisma.advertisementCampaign.create({
      data: {
        campaignCode: `CMP-${Date.now().toString().slice(-6)}`,
        name: body.name.trim(),
        description: body.description || null,
        targetPortalsJson: body.targetPortals,
        startDate: body.startDate ? new Date(body.startDate) : new Date(),
        endDate: body.endDate ? new Date(body.endDate) : null,
        budget: body.budget,
        status: body.status,
        createdByName: req.superAdmin.fullName
      }
    });
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

router.patch('/ads/campaigns/:id', authenticateSuperAdmin, requireSaPermission('Ads', 'manageCampaigns'), async (req, res, next) => {
  try {
    const body = z.object({
      status: z.enum(['DRAFT', 'ACTIVE', 'PAUSED', 'COMPLETED', 'ARCHIVED']).optional(),
      name: z.string().optional()
    }).parse(req.body);
    const updated = await prisma.advertisementCampaign.update({ where: { id: req.params.id }, data: body });
    if (body.status === 'PAUSED') {
      await prisma.platformAdvertisement.updateMany({ where: { campaignId: updated.id, status: 'ACTIVE' }, data: { status: 'PAUSED' } });
    }
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

// Analytics & Exports (Portal, Campaign, Placement, Device, Ad performance)
router.get('/ads/analytics', authenticateSuperAdmin, requireSaPermission('Ads', 'viewAnalytics'), async (_req, res, next) => {
  try {
    const [ads, events, campaigns] = await Promise.all([
      prisma.platformAdvertisement.findMany({ orderBy: { impressions: 'desc' } }),
      prisma.advertisementEvent.findMany({ orderBy: { createdAt: 'desc' }, take: 2000 }),
      prisma.advertisementCampaign.findMany({ include: { ads: true } })
    ]);

    const totalImpressions = ads.reduce((s, a) => s + a.impressions, 0);
    const totalClicks = ads.reduce((s, a) => s + a.clicks, 0);
    const totalUniqueClicks = ads.reduce((s, a) => s + a.uniqueClicks, 0);
    const ctr = totalImpressions > 0 ? Number(((totalClicks / totalImpressions) * 100).toFixed(2)) : 0;

    const byDevice = ['DESKTOP', 'MOBILE', 'TABLET'].map((dev) => ({
      device: dev,
      impressions: events.filter((e) => e.deviceType === dev && e.eventType === 'IMPRESSION').length,
      clicks: events.filter((e) => e.deviceType === dev && e.eventType === 'CLICK').length
    }));

    const byPortal = ['CA_AUDIT', 'WAREHOUSE_ERP', 'BILLNITI', 'PUBLIC_WEBSITE'].map((pk) => {
      const pAds = ads.filter((a) => Array.isArray(a.portalKeysJson) && a.portalKeysJson.includes(pk));
      const imps = pAds.reduce((s, a) => s + a.impressions, 0);
      const clks = pAds.reduce((s, a) => s + a.clicks, 0);
      return { portal: pk, ads: pAds.length, impressions: imps, clicks: clks, ctr: imps ? Number(((clks / imps) * 100).toFixed(2)) : 0 };
    });

    const placementMap = {};
    for (const a of ads) {
      const pls = Array.isArray(a.placementsJson) && a.placementsJson.length ? a.placementsJson : [a.placement];
      for (const pl of pls) {
        if (!placementMap[pl]) placementMap[pl] = { placement: pl, impressions: 0, clicks: 0 };
        placementMap[pl].impressions += a.impressions;
        placementMap[pl].clicks += a.clicks;
      }
    }

    const byCampaign = campaigns.map((c) => {
      const imps = c.ads.reduce((s, a) => s + a.impressions, 0);
      const clks = c.ads.reduce((s, a) => s + a.clicks, 0);
      return { id: c.id, name: c.name, status: c.status, adCount: c.ads.length, impressions: imps, clicks: clks, ctr: imps ? Number(((clks / imps) * 100).toFixed(2)) : 0 };
    });

    res.json({
      totals: {
        totalAds: ads.length,
        totalImpressions,
        totalClicks,
        totalUniqueClicks,
        ctr,
        redemptions: events.filter((e) => e.eventType === 'REDEMPTION').length
      },
      byPortal,
      byPlacement: Object.values(placementMap),
      byDevice,
      byCampaign,
      adPerformance: ads.map((a) => ({
        id: a.id,
        adCode: a.adCode,
        name: a.name,
        title: a.title,
        adType: a.adType,
        status: a.status,
        impressions: a.impressions,
        clicks: a.clicks,
        uniqueClicks: a.uniqueClicks,
        ctr: a.impressions > 0 ? Number(((a.clicks / a.impressions) * 100).toFixed(2)) : 0
      }))
    });
  } catch (err) {
    next(err);
  }
});

router.get('/ads/analytics/export', authenticateSuperAdmin, requireSaPermission('Ads', 'viewAnalytics'), async (req, res, next) => {
  try {
    const format = String(req.query.format || 'csv').toLowerCase();
    const ads = await prisma.platformAdvertisement.findMany({ orderBy: { impressions: 'desc' } });
    const rows = ads.map((a) => ({
      adCode: a.adCode,
      name: a.name,
      adType: a.adType,
      status: a.status,
      portals: Array.isArray(a.portalKeysJson) ? a.portalKeysJson.join(', ') : '',
      impressions: a.impressions,
      clicks: a.clicks,
      uniqueClicks: a.uniqueClicks,
      ctr: a.impressions > 0 ? `${((a.clicks / a.impressions) * 100).toFixed(2)}%` : '0%'
    }));

    const columns = [
      { header: 'Ad Code', key: 'adCode', width: 14 },
      { header: 'Name', key: 'name', width: 24 },
      { header: 'Type', key: 'adType', width: 18 },
      { header: 'Status', key: 'status', width: 12 },
      { header: 'Portals', key: 'portals', width: 28 },
      { header: 'Impressions', key: 'impressions', width: 13 },
      { header: 'Clicks', key: 'clicks', width: 10 },
      { header: 'Unique Clicks', key: 'uniqueClicks', width: 13 },
      { header: 'CTR', key: 'ctr', width: 10 }
    ];

    if (format === 'xlsx') {
      const buf = await buildExcelBuffer({ sheetName: 'Ad Analytics', title: 'BillMaster Internal Advertisement Analytics', columns, rows });
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', 'attachment; filename="billmaster-ad-analytics.xlsx"');
      return res.send(buf);
    }
    if (format === 'pdf') {
      const buf = await buildPdfBuffer({ title: 'BillMaster Internal Advertisement Performance', subtitle: `Exported ${new Date().toISOString().slice(0, 10)}`, columns, rows });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', 'attachment; filename="billmaster-ad-analytics.pdf"');
      return res.send(buf);
    }
    const buf = buildCsvBuffer({ columns, rows });
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="billmaster-ad-analytics.csv"');
    return res.send(buf);
  } catch (err) {
    next(err);
  }
});

// Google AdSense Per-Portal Config (Strictly separated from internal ads)
router.put('/adsense/:portalKey', authenticateSuperAdmin, requireSaPermission('Ads', 'edit'), async (req, res, next) => {
  try {
    const portalKey = String(req.params.portalKey).toUpperCase();
    const body = z.object({
      publisherId: z.string().optional().nullable(),
      isEnabled: z.boolean().optional(),
      verificationStatus: z.enum(['NOT_CONFIGURED', 'PENDING', 'VERIFIED']).optional(),
      complianceStatus: z.enum(['UNKNOWN', 'COMPLIANT', 'ACTION_REQUIRED']).optional(),
      adUnitsJson: z.array(z.any()).optional(),
      adsTxtContent: z.string().optional().nullable(),
      notes: z.string().optional().nullable()
    }).parse(req.body);

    const saved = await prisma.platformAdSenseConfig.upsert({
      where: { portalKey },
      update: { ...body, updatedByName: req.superAdmin.fullName },
      create: { portalKey, ...body, updatedByName: req.superAdmin.fullName }
    });

    await recordPlatformAudit(prisma, {
      actorAdminId: req.superAdmin.id,
      actorName: req.superAdmin.fullName,
      portalKey,
      moduleKey: 'ADSENSE',
      action: 'ADSENSE_CONFIG_UPDATED',
      targetType: 'PlatformAdSenseConfig',
      targetId: saved.id,
      ipAddress: req.ip
    });
    res.json(saved);
  } catch (err) {
    next(err);
  }
});

export default router;
