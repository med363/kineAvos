import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

@Index(['kineId', 'startsAt'], { unique: true })
@Entity()
export class Availability {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column() kineId: string;
  @Column() startsAt: string;
  @Column() durationMinutes: number;
}
