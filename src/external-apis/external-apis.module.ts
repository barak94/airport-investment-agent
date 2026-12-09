import { Module } from '@nestjs/common';
import { NasStatusService } from './nas-status.service';
import { WeatherIfrService } from './weather-ifr.service';

// Outside APIs called at request time: FAA NAS Status (current context) and IEM ASOS (IFR share, cached).
@Module({
  providers: [NasStatusService, WeatherIfrService],
  exports: [NasStatusService, WeatherIfrService],
})
export class ExternalApisModule {}
