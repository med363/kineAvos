import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { JwtModule } from '@nestjs/jwt';
import { User } from './user.entity';
import { Appointment } from './appointment.entity';
import { Exercise } from './exercise.entity';
import { Coverage } from './coverage.entity';
import { Availability } from './availability.entity';
import { AuthController, AuthService } from './auth';
import { CareController, CareService } from './care';

const databaseConfig = process.env.DB_TYPE === 'postgres' || process.env.DB_HOST
  ? {
      type: 'postgres' as const,
      host: process.env.DB_HOST || 'localhost',
      port: Number(process.env.DB_PORT || 5432),
      username: process.env.DB_USER || 'kineavos',
      password: process.env.DB_PASSWORD || 'kineavos-local',
      database: process.env.DB_NAME || 'kineavos',
    }
  : {
      type: 'sqlite' as const,
      database: process.env.SQLITE_DATABASE || 'kineavos.sqlite',
    };

@Module({
  imports: [
    TypeOrmModule.forRoot({
      ...databaseConfig,
      entities: [User, Appointment, Exercise, Coverage, Availability],
      synchronize: process.env.DB_SYNCHRONIZE !== 'false',
    }),
    TypeOrmModule.forFeature([User, Appointment, Exercise, Coverage, Availability]),
    JwtModule.register({ secret: process.env.JWT_SECRET || 'dev-only-change-this-secret', signOptions: { expiresIn: '7d' } }),
  ],
  controllers: [AuthController, CareController], providers: [AuthService, CareService],
})
export class AppModule {}
