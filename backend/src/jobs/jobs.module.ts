import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { BullModule } from '@nestjs/bullmq';
import { JobExecution, JobExecutionSchema } from './job-execution.schema';
import { Tenant, TenantSchema } from '../tenants/tenant.schema';
import { JobsController } from './jobs.controller';
import { JobsService } from './jobs.service';
import { ACTION_DISPATCH_QUEUE } from '../queue/queue.constants';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: JobExecution.name, schema: JobExecutionSchema },
      { name: Tenant.name, schema: TenantSchema },
    ]),
    BullModule.registerQueue({ name: ACTION_DISPATCH_QUEUE }),
  ],
  controllers: [JobsController],
  providers: [JobsService],
})
export class JobsModule {}
