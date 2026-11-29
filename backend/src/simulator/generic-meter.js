'use strict';
function createGenericMeterModel(profile){
 const meterKind=profile.metadata?.simulator?.meterKind||'three-phase-ac';
 return {genericMeter:true,meterKind,phaseVoltageA:232.4,phaseVoltageB:231.1,phaseVoltageC:230.2,
 phaseCurrentA:45.3,phaseCurrentB:48.7,phaseCurrentC:42.9,frequency:50.02,dcVoltage:750,dcCurrent:85,dcPowerW:63750,
 voltageDecimalPoint:3,currentDecimalPoint:3,powerDecimalPoint:4,temperature:36.5,brokenWireDetection:0,
 totalPositiveActiveEnergyWh:1234567,totalReverseActiveEnergyWh:321,voltageTransformationRatio:1,primaryRatedCurrent:100,
 switchIoStatusWord:0,alarmStatusWord:0,phaseVoltageUnbalancePct:0.5,lineVoltageUnbalancePct:0.4,currentUnbalancePct:1.1,
 zeroSequenceVoltage:0.2,zeroSequenceCurrent:0.18,phaseSequence:0,powerFactorA:0.95,powerFactorB:0.95,powerFactorC:0.95,
 systemPowerFactor:0.95,energyTotalPositiveKwh:12345.6,energyTotalNegativeKwh:321.4,
 energyTotalPositiveKvarh:5678.9,energyTotalNegativeKvarh:98.7,energyTotalApparentKvah:18888.8};
}
function computeGenericMeter(device){
 const m=device.model,sim=device.profile.metadata?.simulator||{},opt=device.configuration.options||{};
 const dt=Math.max(100,Number(device.configuration.updateIntervalMs)||1000)/3600000;
 if(m.meterKind==='dc'){
  m.dcVoltage=Math.max(1,Number(opt.dcVoltage??750));m.dcPowerW=Math.max(0,Number(opt.dcPowerKw??63.75))*1000;m.dcCurrent=m.dcPowerW/m.dcVoltage;
  if(device.state==='RUNNING')m.totalPositiveActiveEnergyWh+=m.dcPowerW*dt;
 }else{
  const load=Math.max(0,Number(opt.loadKw??100)),gridKw=load-device.defaultCoupledInverterKw(),gridW=gridKw*1000,pf=0.95,phaseW=gridW/3;
  const q=Math.sign(phaseW||1)*Math.abs(phaseW)*Math.tan(Math.acos(pf)),s=Math.abs(phaseW)/pf;
  m.averagePhaseVoltage=(m.phaseVoltageA+m.phaseVoltageB+m.phaseVoltageC)/3;
  m.lineVoltageAB=(m.phaseVoltageA+m.phaseVoltageB)/2*Math.sqrt(3);m.lineVoltageBC=(m.phaseVoltageB+m.phaseVoltageC)/2*Math.sqrt(3);m.lineVoltageCA=(m.phaseVoltageC+m.phaseVoltageA)/2*Math.sqrt(3);
  m.averageLineVoltage=(m.lineVoltageAB+m.lineVoltageBC+m.lineVoltageCA)/3;
  m.phaseCurrentA=Math.abs(phaseW)/(m.phaseVoltageA*pf);m.phaseCurrentB=Math.abs(phaseW)/(m.phaseVoltageB*pf);m.phaseCurrentC=Math.abs(phaseW)/(m.phaseVoltageC*pf);
  m.averageCurrent=(m.phaseCurrentA+m.phaseCurrentB+m.phaseCurrentC)/3;
  m.phaseActivePowerAW=phaseW;m.phaseActivePowerBW=phaseW;m.phaseActivePowerCW=phaseW;
  m.phaseActivePowerAKw=phaseW/1000;m.phaseActivePowerBKw=phaseW/1000;m.phaseActivePowerCKw=phaseW/1000;
  m.phaseReactivePowerAVar=q;m.phaseReactivePowerBVar=q;m.phaseReactivePowerCVar=q;
  m.phaseReactivePowerAKvar=q/1000;m.phaseReactivePowerBKvar=q/1000;m.phaseReactivePowerCKvar=q/1000;
  m.phaseApparentPowerAVA=s;m.phaseApparentPowerBVA=s;m.phaseApparentPowerCVA=s;
  m.phaseApparentPowerAKva=s/1000;m.phaseApparentPowerBKva=s/1000;m.phaseApparentPowerCKva=s/1000;
  m.totalActivePowerKw=gridKw;m.totalReactivePowerKvar=q*3/1000;m.totalApparentPowerKva=Math.abs(gridW)/pf/1000;
  m.systemActivePowerW=gridW;m.systemReactivePowerVar=q*3;m.systemApparentPowerVA=Math.abs(gridW)/pf;
  m.powerFactorA=gridKw<0?-pf:pf;m.powerFactorB=m.powerFactorA;m.powerFactorC=m.powerFactorA;m.systemPowerFactor=m.powerFactorA;
  if(device.state==='RUNNING'){m.energyTotalPositiveKwh+=Math.max(gridKw,0)*dt;m.energyTotalNegativeKwh+=Math.max(-gridKw,0)*dt;}
 }
 const map=sim.registerValues||{};
 return Object.fromEntries(device.profile.registers.map(r=>{const s=map[r.key],v=typeof s==='number'?s:(typeof s==='string'?m[s]:0);return [r.key,Number.isFinite(Number(v))?Number(v):0];}));
}
module.exports={computeGenericMeter,createGenericMeterModel};
