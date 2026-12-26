import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';
@Entity()
export class Coverage {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column() kineId: string;
  @Column() patientId: string;
  @Column() documentName: string;
  @Column({ default: 'submitted' }) status: string;
  @Column({ default: 0 }) sessionsTotal: number;
  @Column({ default: 0 }) sessionsUsed: number;
  @Column({ default: false }) paidByCnam: boolean;
}
