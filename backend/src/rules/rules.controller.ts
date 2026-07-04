import { Body, Controller, Delete, Get, Param, Post, Put, UseGuards } from '@nestjs/common';
import { TenantAuthGuard } from '../common/tenant-auth.guard';
import { CurrentTenant } from '../common/current-tenant.decorator';
import { TenantDocument } from '../tenants/tenant.schema';
import { RulesService } from './rules.service';

@Controller('rules')
@UseGuards(TenantAuthGuard)
export class RulesController {
  constructor(private rulesService: RulesService) {}

  @Get()
  list(@CurrentTenant() tenant: TenantDocument) {
    return this.rulesService.listForTenant(tenant._id);
  }

  @Get(':id')
  findOne(@CurrentTenant() tenant: TenantDocument, @Param('id') id: string) {
    return this.rulesService.findOneForTenant(tenant._id, id);
  }

  @Post()
  create(@CurrentTenant() tenant: TenantDocument, @Body() dto: any) {
    return this.rulesService.create(tenant._id, dto);
  }

  @Put(':id')
  update(@CurrentTenant() tenant: TenantDocument, @Param('id') id: string, @Body() dto: any) {
    return this.rulesService.update(tenant._id, id, dto);
  }

  @Delete(':id')
  remove(@CurrentTenant() tenant: TenantDocument, @Param('id') id: string) {
    return this.rulesService.remove(tenant._id, id);
  }
}
