import React, { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, ExternalLink, Megaphone, Sparkles, X } from 'lucide-react';

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:4002/api/v1';
const SERVER_ROOT = API_BASE.replace(/\/api\/v1\/?$/, '');

export function resolveMediaSrc(url) {
  if (!url) return '';
  if (/^https?:\/\//i.test(url)) return url;
  if (url.startsWith('/api/')) return `${SERVER_ROOT}${url}`;
  return url;
}

export function AdContentCard({ ad, onCtaClick, onBannerClick, previewMode = false, rightActions = null }) {
  if (!ad) return null;
  const style = ad.styleJson || {};
  const offer = ad.offerJson || {};
  const isVideo = ad.adType === 'VIDEO' || ad.adType === 'VIDEO_TEXT' || ad.mediaType === 'VIDEO';
  const isTextOnly = ad.adType === 'TEXT' || ad.adType === 'ANNOUNCEMENT' || ad.mediaType === 'TEXT';
  const isImageAd = Boolean(ad.mediaUrl) && !isVideo && !isTextOnly;
  const bg = style.bgColor || (ad.adType === 'ANNOUNCEMENT' ? '#101827' : '#FFFFFF');
  const txt = style.textColor || (bg === '#101827' ? '#FFFFFF' : '#101827');
  const hasCoupon = Boolean(offer.couponCode || offer.offerTitle);

  const buttonCls =
    ad.buttonStyle === 'OUTLINE'
      ? 'border border-current bg-transparent hover:opacity-80'
      : ad.buttonStyle === 'DARK'
        ? 'bg-[#101827] text-white hover:opacity-95'
        : ad.buttonStyle === 'GOLD'
          ? 'bg-[#D6B46A] text-[#101827] hover:opacity-95'
          : 'text-[#101827] hover:opacity-95';

  const CtaElement = () => {
    if (!ad.showButton || !ad.destinationUrl) return null;
    const commonProps = {
      onClick: (e) => {
        e.stopPropagation();
        if (onCtaClick) onCtaClick(ad);
      },
      className: `inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-[11px] font-bold transition shrink-0 ${buttonCls}`,
      style: ad.buttonStyle === 'PRIMARY' ? { backgroundColor: ad.buttonColor || '#12B8A6' } : undefined
    };

    if (previewMode) {
      return (
        <span {...commonProps}>
          {ad.ctaText || 'Learn More'} <ExternalLink className="w-3 h-3" />
        </span>
      );
    }
    if (ad.destinationUrl.startsWith('/') && !ad.openInNewTab) {
      return (
        <Link to={ad.destinationUrl} {...commonProps}>
          {ad.ctaText || 'Learn More'} <ExternalLink className="w-3 h-3" />
        </Link>
      );
    }
    return (
      <a
        href={ad.destinationUrl}
        target={ad.openInNewTab || /^https?:\/\//i.test(ad.destinationUrl) ? '_blank' : '_self'}
        rel="noreferrer"
        {...commonProps}
      >
        {ad.ctaText || 'Learn More'} <ExternalLink className="w-3 h-3" />
      </a>
    );
  };

  const clickableBanner = !ad.showButton && ad.bannerClickable && ad.destinationUrl;

  const handleCardClick = () => {
    if (!clickableBanner || previewMode) return;
    if (onBannerClick) onBannerClick(ad);
    if (ad.openInNewTab || /^https?:\/\//i.test(ad.destinationUrl)) {
      window.open(ad.destinationUrl, '_blank', 'noopener,noreferrer');
    } else {
      window.location.assign(ad.destinationUrl);
    }
  };

  return (
    <div
      onClick={handleCardClick}
      style={{ backgroundColor: bg, color: txt }}
      className={`rounded-xl border border-slate-200/90 px-4 py-3 shadow-sm ${clickableBanner ? 'cursor-pointer hover:ring-2 hover:ring-[#12B8A6]' : ''}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          {isVideo && ad.mediaUrl && (
            <video
              src={resolveMediaSrc(ad.mediaUrl)}
              poster={resolveMediaSrc(ad.thumbnailUrl)}
              controls={style.showControls !== false}
              autoPlay={Boolean(style.mutedAutoplay)}
              muted={Boolean(style.mutedAutoplay)}
              loop={false}
              className="w-36 max-h-20 rounded-lg border border-slate-200 object-cover shrink-0 bg-black"
            />
          )}

          {isImageAd && (
            <>
              <img
                src={resolveMediaSrc(ad.mediaUrl)}
                alt={style.altText || ad.title}
                className={`${ad.mobileMediaUrl ? 'hidden sm:block' : ''} w-16 h-12 rounded-lg object-cover border border-slate-200 shrink-0`}
              />
              {ad.mobileMediaUrl && (
                <img
                  src={resolveMediaSrc(ad.mobileMediaUrl)}
                  alt={style.altText || ad.title}
                  className="sm:hidden w-14 h-12 rounded-lg object-cover border border-slate-200 shrink-0"
                />
              )}
            </>
          )}

          {!isVideo && !isImageAd && (
            <div className="w-9 h-9 rounded-lg bg-[#12B8A6]/15 text-[#12B8A6] flex items-center justify-center shrink-0">
              <Megaphone className="w-4 h-4" />
            </div>
          )}

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[9px] font-extrabold uppercase tracking-wider px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 border border-emerald-500/20">
                {ad.adType?.replace(/_/g, ' ') || 'PROMO'}
              </span>
              {hasCoupon && (
                <span className="inline-flex items-center gap-1 text-[10px] font-extrabold px-2 py-0.5 rounded bg-amber-400/20 text-amber-800 border border-amber-400/40 font-mono">
                  <Sparkles className="w-2.5 h-2.5" />
                  {offer.couponCode ? `CODE: ${offer.couponCode}` : offer.offerTitle}
                </span>
              )}
              <span className="font-bold text-xs truncate" style={{ fontSize: style.fontSize || undefined }}>
                {ad.title}
              </span>
            </div>
            {(style.shortDescription || ad.description) && (
              <p className="text-[11px] opacity-80 truncate mt-0.5">{style.shortDescription || ad.description}</p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {rightActions}
          <CtaElement />
        </div>
      </div>
    </div>
  );
}

export default function PortalAdSlot({ portalKey = 'PUBLIC_WEBSITE', placement = 'DASHBOARD', className = '' }) {
  const [ads, setAds] = useState([]);
  const [rotationSeconds, setRotationSeconds] = useState(5);
  const [displayCfg, setDisplayCfg] = useState({ autoRotate: true, manualNav: true, showArrows: true, showIndicators: true, pauseOnHover: true });
  const [index, setIndex] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const sessionKeyRef = useRef(null);

  if (!sessionKeyRef.current && typeof window !== 'undefined') {
    let sid = sessionStorage.getItem('bm_ad_sid');
    if (!sid) {
      sid = `ad_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      sessionStorage.setItem('bm_ad_sid', sid);
    }
    sessionKeyRef.current = sid;
  }

  useEffect(() => {
    let active = true;
    axios.get(`${API_BASE}/super-admin/public/ads`, {
      params: { portal: portalKey, placement, sessionKey: sessionKeyRef.current }
    })
      .then((res) => {
        if (!active) return;
        setAds(res.data?.ads || []);
        setRotationSeconds(Number(res.data?.rotationSeconds) || 5);
        if (res.data?.displayConfig) setDisplayCfg(res.data.displayConfig);
        setIndex(0);
      })
      .catch(() => {});
    return () => { active = false; };
  }, [portalKey, placement]);

  const current = ads[index];

  useEffect(() => {
    if (!current || ads.length <= 1 || dismissed || !displayCfg.autoRotate) return;
    if (displayCfg.pauseOnHover && hovered) return;
    // Do not cut off active video ads mid-playback automatically; honor video duration or default
    const isVideo = current.adType === 'VIDEO' || current.adType === 'VIDEO_TEXT' || current.mediaType === 'VIDEO';
    const adSec = isVideo
      ? Number(current.styleJson?.videoDurationSec || Math.max(10, current.rotationSeconds || 10))
      : Number(current.rotationSeconds || rotationSeconds || 5);
    const ms = Math.max(1000, adSec * 1000);
    const timer = setTimeout(() => {
      setIndex((prev) => (prev + 1) % ads.length);
    }, ms);
    return () => clearTimeout(timer);
  }, [current, ads.length, rotationSeconds, dismissed, hovered, displayCfg.autoRotate, displayCfg.pauseOnHover]);

  useEffect(() => {
    if (!current?.id || dismissed) return;
    axios.post(`${API_BASE}/super-admin/public/ads/${current.id}/event`, {
      type: 'IMPRESSION',
      portalKey,
      placement,
      sessionKey: sessionKeyRef.current
    }).catch(() => {});
  }, [current?.id, dismissed, portalKey, placement]);

  if (dismissed || !current) return null;

  const st = current.styleJson || {};
  const visClasses = [
    st.showDesktop === false ? 'lg:hidden' : '',
    st.showTablet === false ? 'md:hidden lg:block' : '',
    st.showMobile === false ? 'hidden sm:block' : ''
  ].filter(Boolean).join(' ');

  const recordClick = (ad) => {
    axios.post(`${API_BASE}/super-admin/public/ads/${ad.id}/event`, {
      type: 'CLICK',
      portalKey,
      placement,
      sessionKey: sessionKeyRef.current
    }).catch(() => {});
  };

  return (
    <div
      className={`${visClasses} ${className}`}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <AdContentCard
        ad={current}
        onCtaClick={recordClick}
        onBannerClick={recordClick}
        rightActions={
          <div className="flex items-center gap-1.5">
            {ads.length > 1 && displayCfg.manualNav && displayCfg.showArrows && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); setIndex((prev) => (prev - 1 + ads.length) % ads.length); }}
                  className="p-1 rounded-lg border border-slate-200/80 hover:bg-slate-100 text-slate-600"
                  aria-label="Previous Ad"
                >
                  <ChevronLeft className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); setIndex((prev) => (prev + 1) % ads.length); }}
                  className="p-1 rounded-lg border border-slate-200/80 hover:bg-slate-100 text-slate-600"
                  aria-label="Next Ad"
                >
                  <ChevronRight className="w-3 h-3" />
                </button>
              </div>
            )}
            {ads.length > 1 && displayCfg.showIndicators && (
              <div className="flex items-center gap-1">
                {ads.map((a, idx) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={(e) => { e.stopPropagation(); setIndex(idx); }}
                    className={`h-1.5 rounded-full transition-all ${idx === index ? 'bg-[#12B8A6] w-3' : 'bg-slate-300 w-1.5'}`}
                    aria-label={`Ad ${idx + 1}`}
                  />
                ))}
              </div>
            )}
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); setDismissed(true); }}
              className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              title="Dismiss"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        }
      />
    </div>
  );
}
