import { Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { TenantAuthGuard } from '../common/tenant-auth.guard';
import { CurrentTenant } from '../common/current-tenant.decorator';
import { TenantDocument } from '../tenants/tenant.schema';
import { JobsService } from './jobs.service';

@Controller('jobs')
@UseGuards(TenantAuthGuard)
export class JobsController {
  constructor(private jobsService: JobsService) {}

  @Get()
  list(@CurrentTenant() tenant: TenantDocument, @Query('status') status?: string) {
    return this.jobsService.listForTenant(tenant._id, status);
  }

  @Get(':id')
  findOne(@CurrentTenant() tenant: TenantDocument, @Param('id') id: string) {
    return this.jobsService.findOneForTenant(tenant._id, id);
  }

  @Post(':id/replay')
  replay(@CurrentTenant() tenant: TenantDocument, @Param('id') id: string) {
    return this.jobsService.replay(tenant._id, id);
  }
}
