import express from 'express';
import { authenticate, requireOwner } from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';
import { upload } from '../../config/multer.js';
import { updateCompanySchema } from '../../validators/companyBranch.validator.js';
import * as ctrl from './company.controller.js';

const router = express.Router();

router.get('/', authenticate, ctrl.getCompany);
router.patch('/', authenticate, requireOwner, validateBody(updateCompanySchema), ctrl.patchCompany);
router.post('/logo', authenticate, requireOwner, upload.single('logo'), ctrl.uploadLogo);

export default router;
