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

class AppointmentDto { @IsOptional() @IsString() availabilityId?: string; @IsOptional() @IsDateString() startsAt?: string; @IsOptional() @IsInt() @Min(30) @Max(90) durationMinutes?: number; @IsOptional() @IsString() note?: string; }
class AvailabilityDto { @IsDateString() startsAt: string; @IsInt() @Min(15) @Max(180) durationMinutes: number; }
class ConnectKineDto { @IsString() kineId: string; @IsOptional() @IsNumber() @Min(-90) @Max(90) latitude?: number; @IsOptional() @IsNumber() @Min(-180) @Max(180) longitude?: number; @IsOptional() @IsString() locationAddress?: string; }
class KineLocationDto { @IsNumber() @Min(-90) @Max(90) latitude: number; @IsNumber() @Min(-180) @Max(180) longitude: number; @IsString() locationAddress: string; }
class ExerciseDto { @IsString() patientId: string; @IsString() title: string; @IsString() instructions: string; @IsOptional() @IsString() mediaUrl?: string; }
class CoverageDto { @IsString() kineId: string; @IsString() documentName: string; @IsOptional() @IsInt() @Min(1) sessionsTotal?: number; }
class PaymentDto { @IsBoolean() paidByCnam: boolean; }
class AttendanceDto { @IsString() status: string; }
const tunisClock = new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Tunis',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
function isWithinCabinetHours(startsAt: string, durationMinutes: number) {
  const [hour,minute]=tunisClock.format(new Date(startsAt)).split(':').map(Number);
  const startMinutes=hour*60+minute;
  return startMinutes>=8*60&&startMinutes+durationMinutes<=20*60;
}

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
    if(rows.length===0) return rows;
    const ids=[...new Set(rows.map(row=>u.role==='kine'?row.patientId:row.kineId))];
    const people=await this.users.find({where:{id:In(ids)}});
    const byId=new Map(people.map(person=>[person.id,person]));
    return rows.map(row=>{
      if(u.role==='kine') { const person=byId.get(row.patientId); return {...row,patientName:person?`${person.firstName} ${person.lastName}`:'Patient',patientPhone:person?.phone??''}; }
      const person=byId.get(row.kineId); return {...row,kineName:person?`${person.firstName} ${person.lastName}`:'Kinésithérapeute'};
    });
  }
  async bookingOptions(token: string, durationMinutes: number) {
    const u=this.claims(token); if(u.role!=='patient') throw new ForbiddenException();
    if(durationMinutes!==60) throw new ConflictException('La durée des rendez-vous patient est fixée à 1 heure');
    const slots=await this.slots.find({where:{durationMinutes},order:{startsAt:'ASC'}});
    const kineIds=[...new Set(slots.map(slot=>slot.kineId))];
    const appointments=kineIds.length?await this.appts.find({where:{kineId:In(kineIds)}}):[];
    const now=Date.now(), bufferMs=10*60_000;
    const open=slots.filter(slot=>{
      const start=new Date(slot.startsAt).getTime(); if(start<=now||!isWithinCabinetHours(slot.startsAt,slot.durationMinutes)) return false;
      const end=start+slot.durationMinutes*60_000;
      return !appointments.some(appointment=>appointment.kineId===slot.kineId&&appointment.status!=='cancelled'&&start<new Date(appointment.startsAt).getTime()+appointment.durationMinutes*60_000+bufferMs&&end+bufferMs>new Date(appointment.startsAt).getTime());
    });
    return open.map(slot=>({...slot,isBooked:false}));
  }
  async availability(token: string, kineId?: string) {
    const u=this.claims(token);
    const owner=u.role==='kine'?u.sub:kineId;
    if(!owner) throw new NotFoundException('Choisissez un kinésithérapeute');
    const slots=await this.slots.find({where:{kineId:owner},order:{startsAt:'ASC'}});
    if(!slots.length) return [];
    const appointments=await this.appts.find({where:{availabilityId:In(slots.map(slot=>slot.id))}});
    const booked=new Set(appointments.map(a=>a.availabilityId));
    return slots.map(slot=>({...slot,isBooked:booked.has(slot.id)}));
  }
  async addAvailability(token: string, dto: AvailabilityDto) {
    const u=this.claims(token); if(u.role!=='kine') throw new ForbiddenException('Seul le kiné gère ses disponibilités');
    if(new Date(dto.startsAt).getTime()<=Date.now()) throw new ConflictException('Choisissez une date future');
    if(!isWithinCabinetHours(dto.startsAt,dto.durationMinutes)) throw new ConflictException('La disponibilité doit être comprise entre 08:00 et 20:00 (heure de Tunis)');
    const start=new Date(dto.startsAt).getTime(),end=start+dto.durationMinutes*60_000;
    const existing=await this.slots.find({where:{kineId:u.sub}});
    if(existing.some(slot=>{const s=new Date(slot.startsAt).getTime();return s<end+10*60_000&&s+slot.durationMinutes*60_000+10*60_000>start;})) throw new ConflictException('Cette disponibilité chevauche un autre créneau ou ne respecte pas les 10 minutes de battement');
    return this.slots.save(this.slots.create({...dto,kineId:u.sub}));
  }
  async book(token: string, dto: AppointmentDto) {
    const u=this.claims(token); if(u.role!=='patient') throw new ForbiddenException('Seul un patient peut demander une séance');
    const patient=await this.users.findOneBy({id:u.sub}); if(!patient) throw new UnauthorizedException();
    let candidates: Availability[];
    if(dto.availabilityId){const slot=await this.slots.findOneBy({id:dto.availabilityId}); if(!slot) throw new NotFoundException('Créneau introuvable'); candidates=[slot]}
    else {if(!dto.startsAt||!dto.durationMinutes) throw new ConflictException('Choisissez une date, une heure et une durée'); candidates=await this.slots.find({where:{startsAt:dto.startsAt,durationMinutes:dto.durationMinutes}})}
    if(!candidates.length) throw new NotFoundException('Aucun kiné disponible à cet horaire');
    const start=new Date(dto.startsAt||candidates[0].startsAt).getTime(); if(start<=Date.now()) throw new ConflictException('Ce créneau est passé');
    const kineIds=[...new Set(candidates.map(slot=>slot.kineId))];
    const appointments=await this.appts.find({where:{kineId:In(kineIds)}});
    const bufferMs=10*60_000, duration=dto.durationMinutes||candidates[0].durationMinutes;
    if(duration!==60) throw new ConflictException('La durée des rendez-vous patient est fixée à 1 heure');
    if(!isWithinCabinetHours(dto.startsAt||candidates[0].startsAt,duration)) throw new ConflictException('Choisissez une heure entre 08:00 et 19:00');
    const open=candidates.filter(slot=>{
      const booked=appointments.some(a=>a.availabilityId===slot.id&&a.status!=='cancelled');
      const overlaps=appointments.some(a=>a.kineId===slot.kineId&&a.status!=='cancelled'&&start<new Date(a.startsAt).getTime()+a.durationMinutes*60_000+bufferMs&&start+duration*60_000+bufferMs>new Date(a.startsAt).getTime());
      return !booked&&!overlaps;
    });
    if(!open.length) throw new ConflictException('Ce créneau vient d’être réservé');
    const dayStart=new Date(dto.startsAt||candidates[0].startsAt); dayStart.setHours(0,0,0,0); const dayEnd=new Date(dayStart); dayEnd.setDate(dayEnd.getDate()+1);
    const dailyCounts=new Map<string,number>();
    for(const appointment of appointments) if(appointment.status!=='cancelled'&&new Date(appointment.startsAt)>=dayStart&&new Date(appointment.startsAt)<dayEnd) dailyCounts.set(appointment.kineId,(dailyCounts.get(appointment.kineId)||0)+1);
    open.sort((a,b)=>Number(b.kineId===patient.kineId)-Number(a.kineId===patient.kineId)||(dailyCounts.get(a.kineId)||0)-(dailyCounts.get(b.kineId)||0)||a.kineId.localeCompare(b.kineId));
    const slot=open[0];
    try { const saved=await this.appts.save(this.appts.create({kineId:slot.kineId,patientId:u.sub,availabilityId:slot.id,startsAt:slot.startsAt,durationMinutes:slot.durationMinutes,note:dto.note,status:'confirmed'})); const assigned=await this.users.findOneBy({id:slot.kineId}); return {...saved,kineName:assigned?`${assigned.firstName} ${assigned.lastName}`:'Kinésithérapeute'}; }
    catch { throw new ConflictException('Ce créneau vient d’être réservé. Choisissez une autre heure.'); }
  }
  async confirmAppointment(token: string, id: string) {
    const u=this.claims(token);
    if(u.role!=='kine') throw new ForbiddenException('Seul le kiné peut confirmer une séance');
    const appointment=await this.appts.findOneBy({id,kineId:u.sub});
    if(!appointment) throw new NotFoundException('Séance introuvable');
    if(appointment.status!=='pending') throw new ConflictException('Cette séance a déjà été traitée');
    appointment.status='confirmed';
    return this.appts.save(appointment);
  }
  async markAttendance(token: string, id: string, status: string) {
    const u=this.claims(token);
    if(u.role!=='kine') throw new ForbiddenException('Seul le kiné peut marquer la présence');
    if(!['completed','absent'].includes(status)) throw new ConflictException('Statut de séance invalide');
    const appointment=await this.appts.findOneBy({id,kineId:u.sub});
    if(!appointment) throw new NotFoundException('Séance introuvable');
    if(appointment.status!=='confirmed') throw new ConflictException('Seule une séance confirmée peut être marquée');
    appointment.status=status;
    return this.appts.save(appointment);
  }
  async cancelAppointment(token: string, id: string) {
    const u=this.claims(token);
    if(u.role!=='patient') throw new ForbiddenException('Seul le patient peut annuler sa séance');
    const appointment=await this.appts.findOneBy({id,patientId:u.sub});
    if(!appointment) throw new NotFoundException('Séance introuvable');
    if(appointment.status!=='confirmed') throw new ConflictException('Seule une séance confirmée peut être annulée');
    if(new Date(appointment.startsAt).getTime()-Date.now()<24*60*60_000) throw new ConflictException('L’annulation est possible jusqu’à 24 heures avant la séance');
    appointment.status='cancelled';
    appointment.availabilityId=null;
    return this.appts.save(appointment);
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
  @Get('booking-options') bookingOptions(@Headers('authorization') h: string, @Query('durationMinutes') durationMinutes?: string) { return this.care.bookingOptions(this.token(h),Number(durationMinutes||45)); }
  @Post('availability') addAvailability(@Headers('authorization') h: string, @Body() dto: AvailabilityDto) { return this.care.addAvailability(this.token(h),dto); }
  @Post('appointments') book(@Headers('authorization') h: string, @Body() dto: AppointmentDto) { return this.care.book(this.token(h), dto); }
  @Patch('appointments/:id/confirm') confirmAppointment(@Headers('authorization') h: string, @Param('id') id: string) { return this.care.confirmAppointment(this.token(h), id); }
  @Patch('appointments/:id/status') markAttendance(@Headers('authorization') h: string, @Param('id') id: string, @Body() dto: AttendanceDto) { return this.care.markAttendance(this.token(h), id, dto.status); }
  @Patch('appointments/:id/cancel') cancelAppointment(@Headers('authorization') h: string, @Param('id') id: string) { return this.care.cancelAppointment(this.token(h), id); }
  @Get('exercises') exercises(@Headers('authorization') h: string) { return this.care.exercises(this.token(h)); }
  @Post('exercises') addExercise(@Headers('authorization') h: string, @Body() dto: ExerciseDto) { return this.care.addExercise(this.token(h), dto); }
  @Get('cnam') coverages(@Headers('authorization') h: string) { return this.care.coverages(this.token(h)); }
  @Post('cnam') addCoverage(@Headers('authorization') h: string, @Body() dto: CoverageDto) { return this.care.addCoverage(this.token(h), dto); }
  @Patch('cnam/:id/payment') payment(@Headers('authorization') h: string, @Param('id') id: string, @Body() dto: PaymentDto) { return this.care.updatePayment(this.token(h), id, dto.paidByCnam); }
  private token(header?: string) { if (!header?.startsWith('Bearer ')) throw new UnauthorizedException(); return header.slice(7); }
}
