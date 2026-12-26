import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';
@Entity()
export class Exercise {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column() kineId: string;
  @Column() patientId: string;
  @Column() title: string;
  @Column({ type: 'text' }) instructions: string;
  @Column({ nullable: true }) mediaUrl: string;
}
