import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';
export type Role = 'patient' | 'kine';
@Entity()
export class User {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column() firstName: string;
  @Column() lastName: string;
  @Column({ unique: true }) phone: string;
  @Column() passwordHash: string;
  @Column() role: Role;
  @Column({ unique: true, nullable: true }) fiscalId: string;
  @Column({ nullable: true }) kineId: string;
  @Column({ type: 'real', nullable: true }) latitude: number;
  @Column({ type: 'real', nullable: true }) longitude: number;
  @Column({ nullable: true }) locationAddress: string;
  @Column({ nullable: true }) cnamProvider: string;
}
