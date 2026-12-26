sr = 48000
ksmps = 8
nchnls = 2
0dbfs = 1
giSine ftgen 0, 0, 16384, 10, 1

; p4 MIDI pitch, p5 touch, p6 repeatable strike variation.
instr Keys
  iF = cpsmidinn(p4)
  iV = p5
  iHard = iV*iV
  kEnv linsegr 0, .003, 1, .055, .8, 3.6, .08, .23, 0
  kTine expseg 1, .09 + .24*iHard, .12, 2, .001
  aMod oscili kTine*(.3 + iHard*2.7), iF*(1.998 + p6*.005)
  aTone oscili 1, iF, giSine
  aBell oscili .25*iHard*kTine, iF*5.024
  aBody = sin(aTone*.35 + aMod + phasor:a(iF)*6.2831853)
  aBar oscili .18, iF*1.0017
  aKey = tanh((aBody+aBar+aBell)*(.78+.46*iHard))*kEnv*iV*.25
  kPan oscili .085, 2.37, giSine, p6
  aL,aR pan2 aKey, .5 + kPan + limit((p4-60)*.008,-.25,.25)
  outs aL,aR
endin

instr Bass
  iF = cpsmidinn(p4)
  kPitch linseg iF*1.038, .052, iF
  kEnv linsegr 0, .014, 1, .26, .86, .086, 0
  kEdge expseg 1, .17, .3, 1, .1
  aSub oscili 1,kPitch
  aOct oscili .35,kPitch*2
  aEdge vco2 .48,kPitch
  aLow moogladder aEdge, iF*(4+17*kEdge*p5), .21
  aOut = (.55*aSub+.45*tanh((aSub+aOct+aLow)*1.8))*p5*kEnv*.59
  outs aOut,aOut
endin

instr Brass
  iF = cpsmidinn(p4)
  kBreath linsegr 0,.048,1,.21,.76,.14,0
  kBend linseg .977+p6*.017, .077, 1
  kShake linseg 0,.14,0,.24,.013
  kVib oscili kShake, 4.85+p6
  aBuzz vco2 .48, iF*kBend*(1+kVib)
  aBell reson aBuzz, 1260+530*p5, 720, 1
  aHorn butterlp (aBuzz+.32*aBell)*kBreath*p5, 740+2850*kBreath*p5
  aAir rand .019, .01+p6*.96
  aWind reson aAir, 1480, 720, 1
  aOut = (aHorn + aWind*kBreath*p5)
  outs aOut,aOut
endin

instr Drums
  iV = p5
  iVar = p6 - .5
  aNoise rand 1, .01+p6*.96
  if p4 == 36 then
    p3 = .39
    kF expon 1,.045,.02
    aSkin oscili 1, 49 + 2*iVar + (92+110*iV)*kF
    aClick butterlp aNoise, 2400+iV*2000
    aOut = tanh(2*aSkin*exp(-timeinsts()*15) + aClick*.9*exp(-timeinsts()*230))*.97
    iPan = .5
  elseif p4 == 38 || p4 == 37 || p4 == 40 then
    p3 = .29
    iF = (p4==37 ? 338 : 188) + 13*iVar
    aHead oscili .66, iF + 94*exp(-timeinsts()*126)
    aRim oscili .35, iF*(1.74+.12*iVar)
    aWire butterbp aNoise, 2370+iV*1250, 3900
    aOut = tanh((aHead+aRim)*exp(-timeinsts()*34) + aWire*(.49+.51*iV)*exp(-timeinsts()*(29-iVar*7)))
    iPan = .48 + iVar*.045
  else
    p3 = (p4==46 ? .53 : .16)
    aHiss butterhp aNoise, 6450+iVar*600
    aHat butterlp aHiss, 13100
    aRing oscili .09, 8430+210*iVar
    aOut = (aHat*.47+aRing)*exp(-timeinsts()*(p4==46 ? 12 : 62+iVar*18))
    iPan = .69+iVar*.15
  endif
  aGate linseg 0,.0007,1,p3-.009,1,.008,0
  aL,aR pan2 aOut*aGate*iV, iPan
  outs aL,aR
endin
