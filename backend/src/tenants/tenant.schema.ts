import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export type TenantDocument = Tenant & Document;

@Schema({ timestamps: true })
export class Tenant {
  _id: Types.ObjectId;

  @Prop({ required: true, unique: true })
  slug: string; // used in webhook URL: /webhooks/:slug/:source

  @Prop({ required: true })
  name: string;

  // Stub-auth API key. In a real system this would be hashed + rotated.
  @Prop({ required: true, unique: true })
  apiKey: string;

  // Shared secret used to verify HMAC signatures on inbound webhooks for this tenant.
  @Prop({ required: true })
  webhookSecret: string;
}

export const TenantSchema = SchemaFactory.createForClass(Tenant);
