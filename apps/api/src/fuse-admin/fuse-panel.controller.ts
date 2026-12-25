import { Controller, SetMetadata } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { ApiExcludeController } from '@nestjs/swagger';
import { AdminController } from '../admin/admin.controller';
import { FuseAdminGuard, FusePanelAdminGuard } from './fuse-admin.guard';

/**
 * Whole admin panel for Fuse Control: inherits every /admin route, with the signature in place of login + TOTP.
 * SetMetadata (not UseGuards) because UseGuards would add to the login guards inherited from AdminController.
 */
@ApiExcludeController()
@SetMetadata(GUARDS_METADATA, [FuseAdminGuard, FusePanelAdminGuard])
@Controller('fuse-admin/v1/internal/admin')
export class FusePanelController extends AdminController {}
