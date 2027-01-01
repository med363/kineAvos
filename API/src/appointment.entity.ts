import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';
@Entity()
export class Appointment {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column() kineId: string;
  @Column() patientId: string;
  @Column() startsAt: string;
  @Column({ unique: true, nullable: true }) availabilityId: string | null;
  @Column({ default: 45 }) durationMinutes: number;
  @Column({ default: 'pending' }) status: string;
  @Column({ nullable: true }) note: string;
}
