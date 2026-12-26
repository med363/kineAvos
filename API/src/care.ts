import { Body, Controller, Get, Headers, Param, Patch, Post, Query, UnauthorizedException, ForbiddenException, ConflictException, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsBoolean, IsDateString, IsInt, IsNumber, IsOptional, IsString, Min, Max } from 'class-validator';
import { JwtService } from '@nestjs/jwt';
import { In, Repository } from 'typeorm';
import { Appointment } from './appointment.entity';
import { Availability } from './availability.entity';
import { Coverage } from './coverage.entity';
import { Exercise } from './exercise.entity';
import { User } from './user.entity';

class AppointmentDto { @IsString() availabilityId: string; @IsOptional() @IsString() note?: string; }
class AvailabilityDto { @IsDateString() startsAt: string; @IsInt() @Min(15) @Max(180) durationMinutes: number; }
class ConnectKineDto { @IsString() kineId: string; @IsOptional() @IsNumber() @Min(-90) @Max(90) latitude?: number; @IsOptional() @IsNumber() @Min(-180) @Max(180) longitude?: number; @IsOptional() @IsString() locationAddress?: string; }
class KineLocationDto { @IsNumber() @Min(-90) @Max(90) latitude: number; @IsNumber() @Min(-180) @Max(180) longitude: number; @IsString() locationAddress: string; }
class ExerciseDto { @IsString() patientId: string; @IsString() title: string; @IsString() instructions: string; @IsOptional() @IsString() mediaUrl?: string; }
class CoverageDto { @IsString() kineId: string; @IsString() documentName: string; @IsOptional() @IsInt() @Min(1) sessionsTotal?: number; }
class PaymentDto { @IsBoolean() paidByCnam: boolean; }

export class CareService {
  constructor(private jwt: JwtService, @InjectRepository(Appointment) private appts: Repository<Appointment>, @InjectRepository(Availability) private slots: Repository<Availability>, @InjectRepository(User) private users: Repository<User>, @InjectRepository(Exercise) private exs: Repository<Exercise>, @InjectRepository(Coverage) private covs: Repository<Coverage>) {}
  private claims(token: string) { try { return this.jwt.verify<{sub:string;role:string}>(token); } catch { throw new UnauthorizedException(); } }
  async listKines() { return (await this.users.find({where:{role:'kine'}})).map(kine=>({id:kine.id,firstName:kine.firstName,lastName:kine.lastName})); }
  async assignedKine(token: string) { const u=this.claims(token); if(u.role!=='patient') throw new ForbiddenException(); const patient=await this.users.findOneBy({id:u.sub}); if(!patient?.kineId) return {kine:null}; const kine=await this.users.findOneBy({id:patient.kineId,role:'kine'}); return {kine:kine?{id:kine.id,firstName:kine.firstName,lastName:kine.lastName,phone:kine.phone,fiscalId:kine.fiscalId,latitude:kine.latitude,longitude:kine.longitude,locationAddress:kine.locationAddress}:null}; }
  async connectKine(token: string, dto: ConnectKineDto) { const u=this.claims(token); if(u.role!=='patient') throw new ForbiddenException('Seul un patient peut se rattacher à un kiné'); const kine=await this.users.findOneBy({id:dto.kineId,role:'kine'}); if(!kine) throw new NotFoundException('QR code kiné inconnu'); const patient=await this.users.findOneBy({id:u.sub}); if(!patient) throw new UnauthorizedException(); patient.kineId=kine.id; if(kine.latitude==null&&dto.latitude!=null) kine.latitude=dto.latitude; if(kine.longitude==null&&dto.longitude!=null) kine.longitude=dto.longitude; if(!kine.locationAddress?.trim()&&dto.locationAddress?.trim()) kine.locationAddress=dto.locationAddress.trim(); await this.users.save([patient,kine]); return {kine:{id:kine.id,firstName:kine.firstName,lastName:kine.lastName,phone:kine.phone,fiscalId:kine.fiscalId,latitude:kine.latitude,longitude:kine.longitude,locationAddress:kine.locationAddress}}; }
  async setKineLocation(token: string, dto: KineLocationDto) { const u=this.claims(token); if(u.role!=='kine') throw new ForbiddenException('Seul le kiné peut modifier l’adresse du cabinet'); const kine=await this.users.findOneBy({id:u.sub}); if(!kine) throw new UnauthorizedException(); kine.latitude=dto.latitude; kine.longitude=dto.longitude; kine.locationAddress=dto.locationAddress.trim(); await this.users.save(kine); return {latitude:kine.latitude,longitude:kine.longitude,locationAddress:kine.locationAddress}; }
  async appointments(token: string) {
    const u=this.claims(token);
    const rows=await this.appts.find({where:u.role==='kine'?{kineId:u.sub}:{patientId:u.sub},order:{startsAt:'ASC'}});
    if (u.role!=='kine' || rows.length===0) return rows;
    const patients=await this.users.find({where:{id:In([...new Set(rows.map(row=>row.patientId))])}});
    const byId=new Map(patients.map(patient=>[patient.id,patient]));
    return rows.map(row=>{const patient=byId.get(row.patientId);return {...row,patientName:patient?`${patient.firstName} ${patient.lastName}`:'Patient',patientPhone:patient?.phone??''};});
  }
  async availability(token: string, kineId?: string) {
    const u=this.claims(token);
    const owner=u.role==='kine'?u.sub:kineId;
    if(!owner) throw new NotFoundException('Choisissez un kinésithérapeute');
    const slots=await this.slots.find({where:{kineId:owner},order:{startsAt:'ASC'}});
    if(!slots.length) return [];
    const appointments=await this.appts.find({where:{availabilityId:In(slots.map(slot=>slot.id))}});
    const booked=new Set(appointments.map(a=>a.availabilityId));
    return slots.filter(slot=>!booked.has(slot.id));
  }
  async addAvailability(token: string, dto: AvailabilityDto) {
    const u=this.claims(token); if(u.role!=='kine') throw new ForbiddenException('Seul le kiné gère ses disponibilités');
    if(new Date(dto.startsAt).getTime()<=Date.now()) throw new ConflictException('Choisissez une date future');
    const start=new Date(dto.startsAt).getTime(),end=start+dto.durationMinutes*60_000;
    const existing=await this.slots.find({where:{kineId:u.sub}});
    if(existing.some(slot=>{const s=new Date(slot.startsAt).getTime();return s<end&&s+slot.durationMinutes*60_000>start;})) throw new ConflictException('Cette disponibilité chevauche un autre créneau');
    return this.slots.save(this.slots.create({...dto,kineId:u.sub}));
  }
  async book(token: string, dto: AppointmentDto) {
    const u=this.claims(token); if(u.role!=='patient') throw new ForbiddenException('Seul un patient peut demander une séance');
    const slot=await this.slots.findOneBy({id:dto.availabilityId}); if(!slot) throw new NotFoundException('Créneau introuvable');
    const patient=await this.users.findOneBy({id:u.sub}); if(patient?.kineId!==slot.kineId) throw new ForbiddenException('Scannez le QR code de ce kiné avant de réserver');
    if(new Date(slot.startsAt).getTime()<=Date.now()) throw new ConflictException('Ce créneau est passé');
    if(await this.appts.findOneBy({availabilityId:slot.id})) throw new ConflictException('Ce créneau vient d’être réservé');
    return this.appts.save(this.appts.create({kineId:slot.kineId,patientId:u.sub,availabilityId:slot.id,startsAt:slot.startsAt,durationMinutes:slot.durationMinutes,note:dto.note,status:'pending'}));
  }
  async exercises(token: string) { const u=this.claims(token); return this.exs.find({where:u.role==='kine'?{kineId:u.sub}:{patientId:u.sub}}); }
  async addExercise(token: string, dto: ExerciseDto) { const u=this.claims(token); if(u.role!=='kine') throw new ForbiddenException(); return this.exs.save(this.exs.create({...dto,kineId:u.sub})); }
  async coverages(token: string) { const u=this.claims(token); return this.covs.find({where:u.role==='kine'?{kineId:u.sub}:{patientId:u.sub}}); }
  async addCoverage(token: string, dto: CoverageDto) { const u=this.claims(token); if(u.role!=='patient') throw new ForbiddenException('Le patient transmet son dossier CNAM'); return this.covs.save(this.covs.create({...dto,patientId:u.sub,sessionsTotal:dto.sessionsTotal??0})); }
  async updatePayment(token: string, id: string, paidByCnam: boolean) { const u=this.claims(token); if(u.role!=='kine') throw new ForbiddenException(); const row=await this.covs.findOneBy({id,kineId:u.sub}); if(!row) throw new UnauthorizedException('Dossier introuvable'); row.paidByCnam=paidByCnam; row.status=paidByCnam?'paid':'submitted'; return this.covs.save(row); }
}

@Controller()
export class CareController {
  constructor(private care: CareService) {}
  @Get('health') health() { return { status: 'ok' }; }
  @Get('kines') kines() { return this.care.listKines(); }
  @Get('kines/assigned') assignedKine(@Headers('authorization') h: string) { return this.care.assignedKine(this.token(h)); }
  @Post('kines/connect') connectKine(@Headers('authorization') h: string, @Body() dto: ConnectKineDto) { return this.care.connectKine(this.token(h),dto); }
  @Patch('kines/location') setKineLocation(@Headers('authorization') h: string, @Body() dto: KineLocationDto) { return this.care.setKineLocation(this.token(h),dto); }
  @Get('appointments') appointments(@Headers('authorization') h: string) { return this.care.appointments(this.token(h)); }
  @Get('availability') availability(@Headers('authorization') h: string, @Query('kineId') kineId?: string) { return this.care.availability(this.token(h),kineId); }
  @Post('availability') addAvailability(@Headers('authorization') h: string, @Body() dto: AvailabilityDto) { return this.care.addAvailability(this.token(h),dto); }
  @Post('appointments') book(@Headers('authorization') h: string, @Body() dto: AppointmentDto) { return this.care.book(this.token(h), dto); }
  @Get('exercises') exercises(@Headers('authorization') h: string) { return this.care.exercises(this.token(h)); }
  @Post('exercises') addExercise(@Headers('authorization') h: string, @Body() dto: ExerciseDto) { return this.care.addExercise(this.token(h), dto); }
  @Get('cnam') coverages(@Headers('authorization') h: string) { return this.care.coverages(this.token(h)); }
  @Post('cnam') addCoverage(@Headers('authorization') h: string, @Body() dto: CoverageDto) { return this.care.addCoverage(this.token(h), dto); }
  @Patch('cnam/:id/payment') payment(@Headers('authorization') h: string, @Param('id') id: string, @Body() dto: PaymentDto) { return this.care.updatePayment(this.token(h), id, dto.paidByCnam); }
  private token(header?: string) { if (!header?.startsWith('Bearer ')) throw new UnauthorizedException(); return header.slice(7); }
}
