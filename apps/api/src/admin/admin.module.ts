import { Module } from '@nestjs/common';
import { DataModule } from '../data/data.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { AdminController } from './admin.controller';
import { AdminMfaController } from './admin-mfa.controller';
import { AdminMfaService } from './admin-mfa.service';
import { AdminService } from './admin.service';
import { FusePanelController } from '../fuse-admin/fuse-panel.controller';
import { AdminHealthService } from './admin-health.service';

@Module({
  imports: [DataModule, NotificationsModule],
  controllers: [AdminController, AdminMfaController, FusePanelController],
  providers: [AdminService, AdminHealthService, AdminMfaService],
})
export class AdminModule {}
