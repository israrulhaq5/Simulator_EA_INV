'use strict';
function createGenericMeterModel(profile){
 const meterKind=profile.metadata?.simulator?.meterKind||'three-phase-ac';
 return {genericMeter:true,meterKind,phaseVoltageA:232.4,phaseVoltageB:231.1,phaseVoltageC:230.2,
 phaseCurrentA:45.3,phaseCurrentB:48.7,phaseCurrentC:42.9,frequency:50.02,dcVoltage:750,dcCurrent:85,dcPowerW:63750,
 ratedVoltageV:230,ratedCurrentA:100,ratedFrequencyHz:50,energyCounter1:123.45,energyCounter2:67.89,energyCounter3:45.67,energyCounter4:12.34,activeTariff:1,
 voltageDecimalPoint:3,currentDecimalPoint:3,powerDecimalPoint:4,temperature:36.5,brokenWireDetection:0,
 totalPositiveActiveEnergyWh:1234567,totalReverseActiveEnergyWh:321,voltageTransformationRatio:1,primaryRatedCurrent:100,
 switchIoStatusWord:0,alarmStatusWord:0,phaseVoltageUnbalancePct:0.5,lineVoltageUnbalancePct:0.4,currentUnbalancePct:1.1,
 thdVoltageA:1.4,thdVoltageB:1.3,thdVoltageC:1.5,thdCurrentA:2.1,thdCurrentB:2.0,thdCurrentC:2.2,totalCurrentA:136.9,neutralCurrentA:0.18,
 zeroSequenceVoltage:0.2,zeroSequenceCurrent:0.18,phaseSequence:0,powerFactorA:0.95,powerFactorB:0.95,powerFactorC:0.95,
 systemPowerFactor:0.95,energyTotalPositiveKwh:12345.6,energyTotalNegativeKwh:321.4,
 energyTotalPositiveKvarh:5678.9,energyTotalNegativeKvarh:98.7,energyTotalApparentKvah:18888.8,
 janitzaI4CurrentA:0.6,janitzaI5CurrentA:0.4,janitzaI6CurrentA:0.3,
 janitzaTemperatureInput1C:31.2,janitzaTemperatureInput2C:32.1,
 janitzaDigitalInput1:1,janitzaDigitalInput2:0,janitzaDigitalInput3:1,janitzaDigitalInputsBinary:5,
 janitzaI5NotConnected:0,janitzaI6NotConnected:0,janitzaDigitalOutput3:0,janitzaDigitalOutput4:0,janitzaDigitalOutput5:0,
 janitzaDigitalOutput3Condition:0,janitzaDigitalOutput4Condition:0,janitzaDigitalOutput5Condition:0,janitzaDigitalOutput6Condition:0,
 janitzaDigitalInput4:0,janitzaI4Overrange:0,
 lovatoPhaseSequenceOk:1,lovatoPartialActiveImportKwh:1234.56,lovatoPartialActiveExportKwh:45.67,
 lovatoPartialReactiveImportKvarh:234.56,lovatoPartialReactiveExportKvarh:12.34,lovatoPartialApparentKvah:4567.89,
 lovatoHourMeterTotal:12345,lovatoHourMeterPartial:2345,
 phaseAngleA:-17.5,phaseAngleB:-18.1,phaseAngleC:-17.9,totalPhaseAngle:-17.8,eastronAmpereHours:456.7,
 chintImportEnergyPhaseAKwh:4115.2,chintImportEnergyPhaseBKwh:4115.2,chintImportEnergyPhaseCKwh:4115.2,
 chintExportEnergyPhaseAKwh:107.1,chintExportEnergyPhaseBKwh:107.1,chintExportEnergyPhaseCKwh:107.1,
 eastronTotalActiveEnergyKwh:12667,eastronTotalReactiveEnergyKvarh:5877,
 eastronImportActiveEnergyPhaseAKwh:4115.2,eastronImportActiveEnergyPhaseBKwh:4115.2,eastronImportActiveEnergyPhaseCKwh:4115.2,
 eastronExportActiveEnergyPhaseAKwh:107.1,eastronExportActiveEnergyPhaseBKwh:107.1,eastronExportActiveEnergyPhaseCKwh:107.1,
 eastronTotalActiveEnergyPhaseAKwh:4222.3,eastronTotalActiveEnergyPhaseBKwh:4222.3,eastronTotalActiveEnergyPhaseCKwh:4222.3,
 eastronImportReactiveEnergyPhaseAKvarh:1892.9,eastronImportReactiveEnergyPhaseBKvarh:1892.9,eastronImportReactiveEnergyPhaseCKvarh:1892.9,
 eastronExportReactiveEnergyPhaseAKvarh:32.9,eastronExportReactiveEnergyPhaseBKvarh:32.9,eastronExportReactiveEnergyPhaseCKvarh:32.9,
 eastronTotalReactiveEnergyPhaseAKvarh:1925.8,eastronTotalReactiveEnergyPhaseBKvarh:1925.8,eastronTotalReactiveEnergyPhaseCKvarh:1925.8};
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
  m.totalCurrentA=m.phaseCurrentA+m.phaseCurrentB+m.phaseCurrentC;
  m.neutralCurrentA=m.zeroSequenceCurrent;
  m.phaseActivePowerAW=phaseW;m.phaseActivePowerBW=phaseW;m.phaseActivePowerCW=phaseW;
  m.phaseActivePowerAKw=phaseW/1000;m.phaseActivePowerBKw=phaseW/1000;m.phaseActivePowerCKw=phaseW/1000;
  m.phaseReactivePowerAVar=q;m.phaseReactivePowerBVar=q;m.phaseReactivePowerCVar=q;
  m.phaseReactivePowerAKvar=q/1000;m.phaseReactivePowerBKvar=q/1000;m.phaseReactivePowerCKvar=q/1000;
  m.phaseApparentPowerAVA=s;m.phaseApparentPowerBVA=s;m.phaseApparentPowerCVA=s;
  m.phaseApparentPowerAKva=s/1000;m.phaseApparentPowerBKva=s/1000;m.phaseApparentPowerCKva=s/1000;
  m.totalActivePowerKw=gridKw;m.totalReactivePowerKvar=q*3/1000;m.totalApparentPowerKva=Math.abs(gridW)/pf/1000;
  m.systemActivePowerW=gridW;m.systemReactivePowerVar=q*3;m.systemApparentPowerVA=Math.abs(gridW)/pf;
  m.powerFactorA=gridKw<0?-pf:pf;m.powerFactorB=m.powerFactorA;m.powerFactorC=m.powerFactorA;m.systemPowerFactor=m.powerFactorA;
  if(sim.deviceKey==='iskra-mc3x0x'){
   const un=Math.max(1,Number(opt.ratedVoltageV??230)),inA=Math.max(1,Number(opt.ratedCurrentA??100)),fn=Math.max(1,Number(opt.ratedFrequencyHz??50));
   const pn=un*inA/1000,pt=pn*3,norm=(v,base)=>base>0?v/base*100:0;
   const p1=m.phaseActivePowerAKw,p2=m.phaseActivePowerBKw,p3=m.phaseActivePowerCKw;
   const q1=m.phaseReactivePowerAKvar,q2=m.phaseReactivePowerBKvar,q3=m.phaseReactivePowerCKvar;
   const s1=m.phaseApparentPowerAKva,s2=m.phaseApparentPowerBKva,s3=m.phaseApparentPowerCKva;
   Object.assign(m,{
    iskraVoltageU1Pct:norm(m.phaseVoltageA,un),iskraVoltageU2Pct:norm(m.phaseVoltageB,un),iskraVoltageU3Pct:norm(m.phaseVoltageC,un),
    iskraVoltageUAvgPct:norm(m.averagePhaseVoltage,un),iskraVoltageU12Pct:norm(m.lineVoltageAB,un),iskraVoltageU23Pct:norm(m.lineVoltageBC,un),
    iskraVoltageU31Pct:norm(m.lineVoltageCA,un),iskraVoltageULLAvgPct:norm(m.averageLineVoltage,un),
    iskraCurrentI1Pct:norm(m.phaseCurrentA,inA),iskraCurrentI2Pct:norm(m.phaseCurrentB,inA),iskraCurrentI3Pct:norm(m.phaseCurrentC,inA),
    iskraCurrentTotalPct:norm(m.phaseCurrentA+m.phaseCurrentB+m.phaseCurrentC,inA*3),iskraCurrentNeutralPct:norm(m.zeroSequenceCurrent,inA),iskraCurrentAvgPct:norm(m.averageCurrent,inA),
    iskraActiveP1Pct:norm(p1,pn),iskraActiveP2Pct:norm(p2,pn),iskraActiveP3Pct:norm(p3,pn),iskraActiveTotalPct:norm(gridKw,pt),
    iskraReactiveQ1Pct:norm(q1,pn),iskraReactiveQ2Pct:norm(q2,pn),iskraReactiveQ3Pct:norm(q3,pn),iskraReactiveTotalPct:norm(m.totalReactivePowerKvar,pt),
    iskraApparentS1Pct:norm(s1,pn),iskraApparentS2Pct:norm(s2,pn),iskraApparentS3Pct:norm(s3,pn),iskraApparentTotalPct:norm(m.totalApparentPowerKva,pt),
    iskraPf1Pct:m.powerFactorA*100,iskraPf2Pct:m.powerFactorB*100,iskraPf3Pct:m.powerFactorC*100,iskraPfTotalPct:m.systemPowerFactor*100,
    iskraCapIndPf1Pct:Math.sign(q1||1)*Math.abs(m.powerFactorA)*100,iskraCapIndPf2Pct:Math.sign(q2||1)*Math.abs(m.powerFactorB)*100,
    iskraCapIndPf3Pct:Math.sign(q3||1)*Math.abs(m.powerFactorC)*100,iskraCapIndPfTotalPct:Math.sign(m.totalReactivePowerKvar||1)*Math.abs(m.systemPowerFactor)*100,
    iskraAngleU1I1Deg:Math.atan2(q1,p1)*180/Math.PI,iskraAngleU2I2Deg:Math.atan2(q2,p2)*180/Math.PI,iskraAngleU3I3Deg:Math.atan2(q3,p3)*180/Math.PI,
    iskraAngleTotalDeg:Math.atan2(m.totalReactivePowerKvar,gridKw)*180/Math.PI,iskraAngleU1U2Deg:120,iskraAngleU2U3Deg:120,iskraAngleU3U1Deg:120,
    iskraFrequencyPct:norm(m.frequency,fn+10),iskraThdVoltageU12Pct:1.4,iskraThdVoltageU23Pct:1.3,iskraThdVoltageU31Pct:1.5,
    iskraMdActivePositivePct:norm(Math.max(gridKw,0),pt),iskraMdActiveNegativePct:norm(Math.max(-gridKw,0),pt),
    iskraMdReactiveLPct:norm(Math.max(m.totalReactivePowerKvar,0),pt),iskraMdReactiveCPct:norm(Math.max(-m.totalReactivePowerKvar,0),pt),
    iskraMdApparentPct:norm(m.totalApparentPowerKva,pt),iskraMdCurrentI1Pct:norm(m.phaseCurrentA,inA),iskraMdCurrentI2Pct:norm(m.phaseCurrentB,inA),iskraMdCurrentI3Pct:norm(m.phaseCurrentC,inA),
   });
  }
  if(device.state==='RUNNING'){m.energyTotalPositiveKwh+=Math.max(gridKw,0)*dt;m.energyTotalNegativeKwh+=Math.max(-gridKw,0)*dt;}
 }
 if(sim.deviceKey==='chint-dtsu666'||sim.deviceKey?.startsWith('eastron-')){
  m.phaseAngleA=Math.atan2(m.phaseReactivePowerAVar,m.phaseActivePowerAW)*180/Math.PI;
  m.phaseAngleB=Math.atan2(m.phaseReactivePowerBVar,m.phaseActivePowerBW)*180/Math.PI;
  m.phaseAngleC=Math.atan2(m.phaseReactivePowerCVar,m.phaseActivePowerCW)*180/Math.PI;
  m.totalPhaseAngle=Math.atan2(m.systemReactivePowerVar,m.systemActivePowerW)*180/Math.PI;
  if(device.state==='RUNNING'){
   m.energyTotalPositiveKvarh+=Math.max(m.totalReactivePowerKvar,0)*dt;
   m.energyTotalNegativeKvarh+=Math.max(-m.totalReactivePowerKvar,0)*dt;
   m.energyTotalApparentKvah+=m.totalApparentPowerKva*dt;
   m.eastronAmpereHours+=m.averageCurrent*dt;
  }
  const importKwh=m.energyTotalPositiveKwh,exportKwh=m.energyTotalNegativeKwh;
  const importKvarh=m.energyTotalPositiveKvarh,exportKvarh=m.energyTotalNegativeKvarh;
  Object.assign(m,{
   chintImportEnergyPhaseAKwh:importKwh/3,chintImportEnergyPhaseBKwh:importKwh/3,chintImportEnergyPhaseCKwh:importKwh/3,
   chintExportEnergyPhaseAKwh:exportKwh/3,chintExportEnergyPhaseBKwh:exportKwh/3,chintExportEnergyPhaseCKwh:exportKwh/3,
   eastronTotalActiveEnergyKwh:importKwh+exportKwh,eastronTotalReactiveEnergyKvarh:importKvarh+exportKvarh,
   eastronImportActiveEnergyPhaseAKwh:importKwh/3,eastronImportActiveEnergyPhaseBKwh:importKwh/3,eastronImportActiveEnergyPhaseCKwh:importKwh/3,
   eastronExportActiveEnergyPhaseAKwh:exportKwh/3,eastronExportActiveEnergyPhaseBKwh:exportKwh/3,eastronExportActiveEnergyPhaseCKwh:exportKwh/3,
   eastronTotalActiveEnergyPhaseAKwh:(importKwh+exportKwh)/3,eastronTotalActiveEnergyPhaseBKwh:(importKwh+exportKwh)/3,eastronTotalActiveEnergyPhaseCKwh:(importKwh+exportKwh)/3,
   eastronImportReactiveEnergyPhaseAKvarh:importKvarh/3,eastronImportReactiveEnergyPhaseBKvarh:importKvarh/3,eastronImportReactiveEnergyPhaseCKvarh:importKvarh/3,
   eastronExportReactiveEnergyPhaseAKvarh:exportKvarh/3,eastronExportReactiveEnergyPhaseBKvarh:exportKvarh/3,eastronExportReactiveEnergyPhaseCKvarh:exportKvarh/3,
   eastronTotalReactiveEnergyPhaseAKvarh:(importKvarh+exportKvarh)/3,eastronTotalReactiveEnergyPhaseBKvarh:(importKvarh+exportKvarh)/3,eastronTotalReactiveEnergyPhaseCKvarh:(importKvarh+exportKvarh)/3,
  });
 }
 if(sim.deviceKey?.startsWith('janitza-')){
  if(device.state==='RUNNING'){
   m.energyTotalPositiveKvarh+=Math.max(m.totalReactivePowerKvar,0)*dt;
   m.energyTotalNegativeKvarh+=Math.max(-m.totalReactivePowerKvar,0)*dt;
   m.energyTotalApparentKvah+=m.totalApparentPowerKva*dt;
  }
  const activeWh=m.energyTotalPositiveKwh*1000,suppliedWh=m.energyTotalNegativeKwh*1000;
  const inductiveVarh=m.energyTotalPositiveKvarh*1000,capacitiveVarh=m.energyTotalNegativeKvarh*1000;
  const apparentVah=m.energyTotalApparentKvah*1000;
  Object.assign(m,{
   janitzaRotationField:1,
   janitzaActiveEnergyL1Wh:activeWh/3,janitzaActiveEnergyL2Wh:activeWh/3,janitzaActiveEnergyL3Wh:activeWh/3,janitzaActiveEnergyTotalWh:activeWh,
   janitzaSuppliedEnergyL1Wh:suppliedWh/3,janitzaSuppliedEnergyL2Wh:suppliedWh/3,janitzaSuppliedEnergyL3Wh:suppliedWh/3,janitzaSuppliedEnergyTotalWh:suppliedWh,
   janitzaApparentEnergyL1Vah:apparentVah/3,janitzaApparentEnergyL2Vah:apparentVah/3,janitzaApparentEnergyL3Vah:apparentVah/3,janitzaApparentEnergyTotalVah:apparentVah,
   janitzaReactiveEnergyL1Varh:(inductiveVarh+capacitiveVarh)/3,janitzaReactiveEnergyL2Varh:(inductiveVarh+capacitiveVarh)/3,janitzaReactiveEnergyL3Varh:(inductiveVarh+capacitiveVarh)/3,janitzaReactiveEnergyTotalVarh:inductiveVarh+capacitiveVarh,
   janitzaInductiveEnergyL1Varh:inductiveVarh/3,janitzaInductiveEnergyL2Varh:inductiveVarh/3,janitzaInductiveEnergyL3Varh:inductiveVarh/3,janitzaInductiveEnergyTotalVarh:inductiveVarh,
   janitzaCapacitiveEnergyL1Varh:capacitiveVarh/3,janitzaCapacitiveEnergyL2Varh:capacitiveVarh/3,janitzaCapacitiveEnergyL3Varh:capacitiveVarh/3,janitzaCapacitiveEnergyTotalVarh:capacitiveVarh,
  });
 }
 if(sim.deviceKey==='lovato-dmg210'||sim.deviceKey==='lovato-dmed330'){
  if(device.state==='RUNNING'){
   m.energyTotalPositiveKvarh+=Math.max(m.totalReactivePowerKvar,0)*dt;
   m.energyTotalNegativeKvarh+=Math.max(-m.totalReactivePowerKvar,0)*dt;
   m.energyTotalApparentKvah+=m.totalApparentPowerKva*dt;
  }
  m.lovatoPhaseSequenceOk=1;
  m.lovatoPartialActiveImportKwh=m.energyTotalPositiveKwh/10;
  m.lovatoPartialActiveExportKwh=m.energyTotalNegativeKwh/10;
  m.lovatoPartialReactiveImportKvarh=m.energyTotalPositiveKvarh/10;
  m.lovatoPartialReactiveExportKvarh=m.energyTotalNegativeKvarh/10;
  m.lovatoPartialApparentKvah=m.energyTotalApparentKvah/10;
 }
 const map=sim.registerValues||{};
 return Object.fromEntries(device.profile.registers.map(r=>{const s=map[r.key],v=typeof s==='number'?s:(typeof s==='string'?m[s]:0);return [r.key,Number.isFinite(Number(v))?Number(v):0];}));
}
module.exports={computeGenericMeter,createGenericMeterModel};
