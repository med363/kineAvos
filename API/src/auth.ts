import { BadRequestException, Body, ConflictException, Controller, Post, UnauthorizedException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsIn, IsNumber, IsOptional, IsString, Max, Min, MinLength } from 'class-validator';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { Repository } from 'typeorm';
import { User, Role } from './user.entity';
/*//*//*//**
 * 
 */
class RegisterDto {
  @IsString() @MinLength(1) firstName: string;
  @IsString() @MinLength(1) lastName: string;
  @IsString() @MinLength(6) phone: string;
  @IsString() @MinLength(8) password: string;
  @IsIn(['patient', 'kine']) role: Role;
  @IsOptional() @IsString() fiscalId?: string;
  @IsOptional() @IsNumber() @Min(-90) @Max(90) latitude?: number;
  @IsOptional() @IsNumber() @Min(-180) @Max(180) longitude?: number;
  @IsOptional() @IsString() locationAddress?: string;
}
class LoginDto { @IsString() phone: string; @IsString() password: string; }

export class AuthService {
  constructor(@InjectRepository(User) private users: Repository<User>, private jwt: JwtService) {}
  async register(dto: RegisterDto) {
    const fiscalId = dto.fiscalId?.trim();
    if (dto.role === 'kine' && !fiscalId) throw new BadRequestException('Le matricule fiscal est obligatoire pour un kiné');
    if (dto.role === 'kine' && (dto.latitude == null || dto.longitude == null || !dto.locationAddress?.trim())) throw new BadRequestException('Placez le repère du cabinet sur la carte pendant l’inscription');
    if (dto.role === 'patient' && dto.fiscalId) throw new BadRequestException('Le matricule fiscal est réservé au kiné');
    if (dto.role === 'patient' && (dto.latitude != null || dto.longitude != null || dto.locationAddress)) throw new BadRequestException('La localisation du cabinet est réservée au kiné');
    if (await this.users.findOneBy({ phone: dto.phone })) throw new ConflictException('Numéro déjà inscrit');
    if (fiscalId && await this.users.findOneBy({ fiscalId })) throw new ConflictException('Matricule fiscal déjà utilisé');
    const user = this.users.create({ ...dto, fiscalId: dto.role === 'kine' ? fiscalId : undefined, latitude: dto.role === 'kine' ? dto.latitude : undefined, longitude: dto.role === 'kine' ? dto.longitude : undefined, locationAddress: dto.role === 'kine' ? dto.locationAddress?.trim() : undefined, passwordHash: await bcrypt.hash(dto.password, 12) });
    await this.users.save(user);
    return this.issue(user);
  }
  async login(phone: string, password: string) {
    const user = await this.users.findOneBy({ phone });
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) throw new UnauthorizedException('Identifiants incorrects');
    return this.issue(user);
  }
  private issue(user: User) {
    const payload = { sub: user.id, role: user.role };
    return { accessToken: this.jwt.sign(payload), user: { id: user.id, firstName: user.firstName, lastName: user.lastName, phone: user.phone, role: user.role, fiscalId: user.role === 'kine' ? user.fiscalId : undefined, latitude: user.role === 'kine' ? user.latitude : undefined, longitude: user.role === 'kine' ? user.longitude : undefined, locationAddress: user.role === 'kine' ? user.locationAddress : undefined } };
  }
}

@Controller('auth')
export class AuthController {
  constructor(private auth: AuthService) {}
  @Post('register') register(@Body() dto: RegisterDto) { return this.auth.register(dto); }
  @Post('login') login(@Body() dto: LoginDto) { return this.auth.login(dto.phone, dto.password); }
}
