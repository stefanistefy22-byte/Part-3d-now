import React, { useEffect } from 'react';
import * as THREE from 'three';
import { useThree } from '@react-three/fiber';
import { AbsoluteFill, Audio, staticFile, useCurrentFrame, getInputProps } from 'remotion';
import { ThreeCanvas } from '@remotion/three';
import { BlockyCharacter, mascotLook, CAST, SKIN, Look } from './components/BlockyCharacter';
import { TimeOfDay, LIGHT, Car } from './components/Town';
import { City, W, SIDEWALK, CURB_Y } from './components/City';
import { Crowd } from './components/Crowd';
import { StoryCamera } from './components/StoryCamera';
import { WordSubtitles, WordTiming } from './components/WordSubtitles';
import { NameTag, SignPlane, StreetClock, BreadStand, Burst, QMark, Plaza, CityHall, Billboard, Bubble, Sparks } from './components/StoryProps';
import timings from '../public/timings.json';

// ---------------------------------------------------------------------------------------------
// Part 1 – "Hilang". Every cut is anchored to a spoken word (A(i) = start frame of word i), so
// the picture always follows the voice. Silent comedy beats were added to the audio after
// "tepat.", "TIING!", "HILANG.", "rotinya!", "Kusumawardhana.", "HUSS!", "raksasa.", "Pak Lurah." and "HILANG." (2nd).
// ---------------------------------------------------------------------------------------------
const IP = getInputProps() as { shadows?: boolean; dpr?: number; aa?: boolean; mascotColor?: string; slogan?: string };
const HERO = mascotLook(IP.mascotColor ?? '#f7c51e', IP.slogan ?? 'di kota ini!');

type V3 = [number, number, number];
type Cam = { from: V3; to: V3; look: V3; lookTo?: V3; fov?: number; float?: number };
const TW = (timings as { words: { word: string; startFrame: number; endFrame: number; emphasis: boolean }[] }).words;
const A = (i: number) => TW[i].startFrame;
export const TOTAL: number = (timings as { durationInFrames: number }).durationInFrames;

const SW = W(SIDEWALK), CY = CURB_Y;
const HALL: V3 = [88, 0, -520];
const BOARD: V3 = [58, 0, -472];
const PY = 0.1;
const FWD = Math.PI;

const JAGO: Look = CAST.jock;
const CANTIK: Look = { ...CAST.partyGirl, hat: 'none' };
const BRO: Look = CAST.nerd;
const HAJI: Look = CAST.granny;
const BOSS: Look = CAST.richMan;
const BAKER: Look = { skin: SKIN.light, shirt: '#ffffff', pants: '#c9c9d1', hat: 'cap', hatColor: '#ffffff', hatAccent: '#e0457b', print: 'stripes', printColor: '#e0457b', shoes: '#ffffff' };
const LURAH: Look = { skin: SKIN.tan, shirt: '#8c3b34', pants: '#2b2b33', print: 'suit', hat: 'tophat', hatColor: '#2b2b33', hatAccent: '#d7262b', accessory: 'medallion', shoes: '#1b1b1b' };

const cl = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const sm = (x: number) => { const k = cl(x); return k * k * (3 - 2 * k); };
const ang = (a: V3, b: V3) => Math.atan2(b[0] - a[0], b[2] - a[2]);
const v = (x: number, y: number, z: number): V3 => [x, y, z];
/** pop-in scale for a speech bubble that appears at absolute frame t0 */
const pop = (t: number, t0: number, t1 = t0 + 70) => (t < t0 ? 0 : t > t1 ? 1 - sm((t - t1) / 8) : sm((t - t0) / 6));

/** Camera orbiting a subject at p (feet). az=0 → camera on the +z side; a character with rotationY=az faces it.
 *  d2/spin let the camera pull back / circle during the shot. */
function orb(p: V3, az: number, d: number, o: { ly?: number; h?: number; push?: number; fov?: number; slide?: number; float?: number; d2?: number; spin?: number; h2?: number } = {}): Cam {
  const ly = o.ly ?? 4, h = o.h ?? ly + 0.5, push = o.push ?? 0.07, slide = o.slide ?? 0, spin = o.spin ?? 0;
  const s = Math.sin(az), c = Math.cos(az), px = c, pz = -s;
  const from: V3 = [p[0] + s * d, p[1] + h, p[2] + c * d];
  const look: V3 = [p[0], p[1] + ly, p[2]];
  const dd = o.d2 ?? d * (1 - push), hh = o.h2 ?? h;
  const s2 = Math.sin(az + spin), c2 = Math.cos(az + spin);
  const to: V3 = [p[0] + s2 * dd + px * slide, p[1] + hh, p[2] + c2 * dd + pz * slide];
  const lookTo: V3 = [look[0] + px * slide * 0.5, look[1], look[2] + pz * slide * 0.5];
  return { from, to, look, lookTo, fov: o.fov ?? 42, float: o.float };
}
const tagY = (p: V3) => v(p[0], p[1] + 7.3, p[2]);

interface Shot {
  at: number; tod: TimeOfDay; focus: V3; cam: Cam;
  actors: (t: number, lf: number, len: number, camPos: V3) => React.ReactNode;
  keepClear?: V3[]; sunDir?: V3; shadowSize?: number; party?: boolean;
  fx?: (t: number, lf: number, len: number) => { color: string; opacity: number } | null;
}

// ------------------------------------------------------------------ recurring blocking
const BZ = -30;
const STAND: V3 = [SW - 1.5, CY, BZ];
const BAKER_P: V3 = [SW + 2, CY, BZ];
const GROUP_C: V3 = [SW - 2, CY, BZ];
const HERO_P: V3 = [SW, CY, BZ];
const Stall: React.FC = () => <BreadStand position={STAND} ry={-Math.PI / 2} />;

const Named: React.FC<{ look: Look; name: string; p: V3; az: number; expr?: any; action?: any; t: number; phase?: number }> =
  ({ look, name, p, az, expr = 'smile', action = 'talk', t, phase = 0 }) => (
    <>
      <BlockyCharacter look={look} expression={expr} action={action} t={t} position={p} rotationY={az} phase={phase} />
      <NameTag text={name} position={tagY(p)} ry={az} />
    </>
  );

/** the announcement board; the lines are revealed exactly as the narrator reads them */
const Board: React.FC<{ t: number }> = ({ t }) => {
  const show = t < A(84) ? 0 : t < A(86) ? 1 : t < A(89) ? 2 : t < A(90) ? 3 : t < A(91) ? 4 : t < A(92) ? 5 : 6;
  const stamp = t < A(91) + 10 ? 0 : sm((t - A(91) - 10) / 6);
  return <Billboard position={BOARD} show={show} stamp={stamp} />;
};
const PlazaSet: React.FC<{ t: number; glow?: number; hall?: boolean }> = ({ t, glow = 0.3, hall = true }) => (
  <>
    <Plaza position={[88, PY - 0.02, -440]} w={130} d={140} />
    {hall && <CityHall position={HALL} glow={glow} />}
    <Board t={t} />
  </>
);
const HERO_PLAZA: V3 = [58, PY, -452];

// ------------------------------------------------------------------ the shots
const SHOTS: Shot[] = [
  // 1 · "Di kota ini..." crane down over the town
  { at: 0, tod: 'day', focus: [10, 0, -30], shadowSize: 110, keepClear: [[SW, -20, 8]],
    cam: { from: [-70, 95, 60], to: [-52, 70, 30], look: [12, 0, -34], lookTo: [14, 0, -40], fov: 50 },
    actors: (t, lf) => <BlockyCharacter look={HERO} action="walk" t={t} position={[SW, CY, -14 - lf * 0.12]} rotationY={FWD} /> },

  // 2 · "...semua orang punya nama panggilan." neighbours greet each other by nickname (speech bubbles)
  { at: A(3) + 10, tod: 'day', focus: GROUP_C, keepClear: [[GROUP_C[0], GROUP_C[2], 18]], sunDir: [-30, 40, 24],
    cam: orb(GROUP_C, -Math.PI / 2 + 0.3, 27, { ly: 3.8, fov: 50, spin: -0.5, d2: 25 }),
    actors: (t) => {
      const az = -Math.PI / 2 + 0.3;
      const ps: V3[] = [[GROUP_C[0], CY, BZ - 4.6], [GROUP_C[0], CY, BZ], [GROUP_C[0], CY, BZ + 4.6]];
      return <>
        <Named look={JAGO} name="Bang Jago" p={ps[0]} az={az} expr="grin" action="wave" t={t} />
        <Named look={CANTIK} name="Mbak Cantik" p={ps[1]} az={az} expr="wink" action="talk" t={t} phase={1} />
        <Named look={BRO} name="Mas Bro" p={ps[2]} az={az} expr="laugh" action="cheer" t={t} phase={2} />
        <Bubble text="Pagi, Mbak Cantik!" position={v(ps[0][0], 12.4, ps[0][2] + 1.5)} ry={az} scale={pop(t, A(3) + 24, A(8))} tail="l" />
        <Bubble text="Eh, Bang Jago!" position={v(ps[1][0], 12.4, ps[1][2])} ry={az} scale={pop(t, A(3) + 34, A(8))} tail="r" />
        <Bubble text="Woy, Bro!" position={v(ps[2][0], 12.4, ps[2][2] - 1.5)} ry={az} scale={pop(t, A(3) + 44, A(8))} tail="l" />
      </>;
    } },

  // 3 · "Ada Bang Jago."
  { at: A(8), tod: 'day', focus: [-6, 0, -48], keepClear: [[-6, -48, 14]], sunDir: [10, 40, 24],
    cam: orb([-6, 0, -48], 0.45, 11, { ly: 4.3, fov: 42, spin: -0.35, d2: 10 }),
    actors: (t) => <>
      <Named look={JAGO} name="Bang Jago" p={[-6, 0, -48]} az={0.2} expr="grin" action="wave" t={t} />
      <Bubble text="Woi!" position={v(-9.6, 10.6, -47)} ry={0.4} scale={pop(t, A(9) + 4, A(11))} tail="r" />
      <Sparks position={v(-6, 9, -48)} lf={t - A(10)} n={8} radius={4.5} />
    </> },

  // 4 · "Ada Mbak Cantik. Ada Mas Bro." – the camera slides from one to the other
  { at: A(11), tod: 'day', focus: [2, 0, -48], keepClear: [[2, -48, 22]], sunDir: [-10, 40, 24],
    cam: { from: [-5, 6.5, -25], to: [8, 6.5, -25], look: [-5, 4.4, -48], lookTo: [8, 4.4, -48], fov: 44 },
    actors: (t) => <>
      <Named look={CANTIK} name="Mbak Cantik" p={[-5, 0, -48]} az={0.1} expr="wink" action="talk" t={t} phase={1} />
      <Named look={BRO} name="Mas Bro" p={[8, 0, -48]} az={-0.1} expr="laugh" action="cheer" t={t} phase={2} />
      <Bubble text="Halo, semuanya!" position={v(-8.4, 10.6, -47)} ry={0.1} scale={pop(t, A(12) + 4, A(14))} tail="r" />
      <Bubble text="Santai, Bro!" position={v(11.2, 10.6, -47)} ry={-0.1} scale={pop(t, A(15) + 2, A(17))} tail="l" />
    </> },

  // 5 · "Dan gue... si Kuning." ECU, then the camera pulls back to show the hoodie and his own plaque
  { at: A(17), tod: 'day', focus: HERO_P, keepClear: [[HERO_P[0], HERO_P[2], 16]], sunDir: [-30, 40, 24],
    cam: orb(HERO_P, -Math.PI / 2 + 0.4, 6.8, { ly: 4.1, fov: 42, d2: 17, spin: -0.5, h2: 5.2 }),
    actors: (t) => <>
      <BlockyCharacter look={HERO} expression="grin" action="talk" t={t} position={HERO_P} rotationY={-Math.PI / 2 + 0.1} />
      <NameTag text="Kuning" position={tagY(HERO_P)} ry={-Math.PI / 2 + 0.1} scale={sm((t - A(19)) / 8)} color="#fff3b0" />
      <Sparks position={v(HERO_P[0], HERO_P[1] + 7.3, HERO_P[2])} lf={t - A(19)} n={8} radius={4} />
    </> },

  // 6 · "Pagi itu semuanya normal..." an ordinary morning – nearly locked-off camera (tiny slow drift) so nothing feels dizzy
  { at: A(21), tod: 'day', focus: [10, 0, -30], keepClear: [[SW, -30, 14]],
    cam: { from: [38, 8.5, 4], to: [35, 8.5, 1], look: [2, 4, -38], lookTo: [2, 4, -38], fov: 46, float: 0.4 },
    actors: (t, lf) => <>
      <Stall />
      <BlockyCharacter look={BAKER} expression="grin" action="talk" t={t} position={BAKER_P} rotationY={-Math.PI / 2} />
      <BlockyCharacter look={BRO} expression="smile" action="idle" t={t} position={[10.5, 0, BZ]} rotationY={Math.PI / 2} phase={1} talking />
      <BlockyCharacter look={JAGO} expression="smile" action="walk" t={t} position={[SW, CY, -4 - lf * 0.13]} rotationY={FWD} />
      <BlockyCharacter look={CANTIK} expression="wink" action="walk" t={t} position={[SW - 4.5, CY, -6 - lf * 0.13]} rotationY={FWD} phase={2} />
      <Bubble text="Roti hangat!" position={v(BAKER_P[0] - 3, 12.6, BAKER_P[2])} ry={-Math.PI / 2 + 0.7} scale={pop(t, A(22), A(25))} tail="r" />
    </> },

  // 7 · "sampai jam delapan tepat. ... TIING!" ONE continuous clock shot (shown once): slow push-in, "08.00 WIB" label, flash + burst on the chime
  { at: A(25), tod: 'day', focus: [-17.5, 0, BZ], keepClear: [[-17.5, BZ, 14]], sunDir: [30, 40, 20],
    cam: { from: [10, 15.4, BZ], to: [5, 15.4, BZ], look: [-17.5, 15.2, BZ], fov: 44 },
    fx: (t) => ({ color: '#ffffff', opacity: t < A(29) ? 0 : 0.95 * (1 - sm((t - A(29)) / 16)) }),
    actors: (t) => {
      const lab = pop(t, A(27) - 4, 99999);
      return <>
        <StreetClock position={[-SW, CY, BZ]} ry={Math.PI / 2} />
        <group position={[-SW + 0.9, CY + 10.4, BZ]} rotation={[0, Math.PI / 2, 0]} scale={lab}>
          <SignPlane id="jam800" w={8.4} h={2.8} bg="#14151b" border="#ff9d2e" position={[0, 0, 0]} ppu={60} lines={[{ t: '08.00 WIB', size: 120, color: '#ff9d2e' }]} />
        </group>
        <Burst text="TIING!" position={v(-12, 22, BZ + 6)} ry={Math.PI / 2 - 0.15} scale={t < A(29) ? 0 : 0.2 + 0.4 * sm((t - A(29)) / 6)} rz={0.12} />
        <Sparks position={v(-SW + 1.5, 16.9, BZ)} lf={t - A(29)} n={12} radius={9} color="#ffffff" />
      </>;
    } },

  // 10 · "Tiba-tiba... semua nama panggilan" the plaques pop off every head
  { at: A(30), tod: 'day', focus: [0, 0, -42], keepClear: [[0, -42, 26]],
    cam: { from: [0, 8.5, -6], to: [0, 9.5, -12], look: [0, 6, -42], fov: 48 },
    actors: (t) => {
      const lift = sm((t - A(30) - 14) / 24) * 30, sc = 1 - sm((t - A(30) - 40) / 14), shocked = t > A(30) + 24;
      const cast: [Look, string, number, number][] = [[JAGO, 'Bang Jago', -6, -44], [CANTIK, 'Mbak Cantik', -2.6, -40], [BRO, 'Mas Bro', 1.4, -44], [HAJI, 'Bu Haji', 4.8, -40], [BOSS, 'Pak Boss', -4, -51], [BAKER, 'Koh Roti', 2.6, -51]];
      return <>
        {cast.map(([lk, nm, x, z], i) => {
          const p: V3 = [x, 0, z], ry = ang(p, [0, 0, -6]);
          return (
            <React.Fragment key={nm}>
              <BlockyCharacter look={lk} expression={shocked ? 'shocked' : 'smile'} action={shocked ? 'panic' : 'talk'} t={t} position={p} rotationY={ry} phase={i} />
              <NameTag text={nm} position={[x, 7.3 + lift, z]} ry={ry} scale={sc} spin={t > A(30) + 14 ? (t - A(30) - 14) * 0.3 : 0} />
              <Sparks position={[x, 7.3 + 30, z]} lf={t - A(30) - 50 - i * 2} n={6} radius={3} />
            </React.Fragment>
          );
        })}
        <Crowd seed="tiba" count={8} area={[-12, 12, -72, -56]} t={t} minGap={4.2} lookAt={[0, 0, -6]} actions={['talk', 'wave', 'idle']} />
      </>;
    } },

  // 11 · "HILANG." + silent beat: chaos seen from above
  { at: A(34), tod: 'day', focus: [0, 0, -46], keepClear: [[0, -46, 24]],
    cam: { from: [12, 34, -8], to: [8, 24, -22], look: [0, 3, -46], fov: 48 },
    actors: (t) => <>
      <Crowd seed="panic" count={18} area={[-11, 11, -72, -36]} t={t} minGap={4.2} lookAt={[0, 0, -20]} actions={['panic', 'panic', 'shrug', 'run']} />
      <BlockyCharacter look={JAGO} expression="shocked" action="panic" t={t} position={[-2, 0, -46]} rotationY={0.4} phase={2} />
      <Burst text="HAH?!" position={v(0, 14, -46)} ry={0.5} rz={-0.1} scale={0.2 + 0.9 * sm((t - A(34)) / 6)} fill="#ffffff" ink="#d7262b" />
      <Bubble text="Nama gue mana?!" position={v(-6, 10, -52)} ry={0.4} scale={pop(t, A(34) + 16, A(35))} tail="r" />
    </> },

  // 12 · "Tukang roti teriak," the baker yells
  { at: A(35), tod: 'day', focus: STAND, keepClear: [[STAND[0], STAND[2], 20]], sunDir: [-40, 40, 20],
    cam: orb(BAKER_P, -Math.PI / 2 + 1.15, 9.5, { ly: 4.5, h: 6.4, fov: 42, push: 0.1, spin: -0.25 }),
    actors: (t) => <>
      <Stall />
      <BlockyCharacter look={BAKER} expression="laugh" action="holdOut" t={t} position={BAKER_P} rotationY={-Math.PI / 2 + 0.35} talking />
    </> },

  // 13 · "Bang Jago, rotinya!" – he shouts, bread flies, Jago walks away without turning
  { at: A(38), tod: 'day', focus: [SW, 0, -40], keepClear: [[SW, -40, 24]], sunDir: [-30, 40, 20],
    cam: { from: [SW - 13, 8, -6], to: [SW - 15, 8, -12], look: [SW + 1, 4, -36], lookTo: [SW + 1, 4, -44], fov: 46 },
    actors: (t, lf) => {
      const k = cl((t - A(40)) / 26);
      return <>
        <Stall />
        <BlockyCharacter look={BAKER} expression="angry" action="holdOut" t={t} position={BAKER_P} rotationY={-Math.PI / 2 + 0.7} talking />
        <BlockyCharacter look={JAGO} expression="smile" action="walk" t={t} position={[SW - 6, CY, BZ - 6 - lf * 0.15]} rotationY={FWD} phase={1} />
        {[0, 1, 2].map((i) => k > 0 && k < 1 && <mesh key={i} position={[BAKER_P[0] - 4 - k * 9, CY + 5 + Math.sin(k * Math.PI) * 5 + i, BZ - k * (9 + i * 3) - i * 2]} rotation={[k * 8, k * 5, 0]} scale={[1.1, 0.6, 0.6]} castShadow><sphereGeometry args={[0.8, 12, 10]} /><meshStandardMaterial color="#d99a45" roughness={0.8} /></mesh>)}
        <Bubble text="ROTINYA, BANG!" position={v(BAKER_P[0] - 1, 12.8, BAKER_P[2] + 3)} ry={-Math.PI / 2 + 0.9} scale={pop(t, A(38) + 4, A(41))} tail="r" />
      </>;
    } },

  // 14 · "Nggak ada yang nengok." the whole street keeps walking
  { at: A(41), tod: 'day', focus: [10, 0, -36], keepClear: [[STAND[0], STAND[2], 16]],
    cam: { from: [38, 10, -6], to: [32, 9.5, -12], look: [6, 4, -36], lookTo: [8, 4, -38], fov: 48 },
    actors: (t) => <>
      <Stall />
      <BlockyCharacter look={BAKER} expression="sad" action="holdOut" t={t} position={BAKER_P} rotationY={-Math.PI / 2} talking={false} />
      <Bubble text="..." position={v(BAKER_P[0] - 1, 12.6, BAKER_P[2])} ry={-Math.PI / 2 + 0.8} scale={pop(t, A(42), A(45))} tail="r" />
      <Crowd seed="ignore" count={12} area={[-10, 10, -62, -30]} t={t} minGap={4.4} lookAt={[0, 0, -110]} actions={['walk', 'idle', 'talk']} />
    </> },

  // 15 · "Soalnya nama asli Bang Jago itu..." slow push on Jago
  { at: A(45), tod: 'day', focus: [6, 0, -44], keepClear: [[6, -44, 16]], sunDir: [-20, 40, 24],
    cam: orb([6, 0, -44], 0.3, 16, { ly: 3.8, fov: 44, d2: 7, spin: -0.5, h2: 4.6 }),
    actors: (t) => <BlockyCharacter look={JAGO} expression="worried" action="headScratch" t={t} position={[6, 0, -44]} rotationY={0.0} talking={false} /> },

  // 16 · the long real name appears word by word on a sign – always fully in frame (board 12 wide, camera ≥ 29 away)
  { at: A(51), tod: 'day', focus: [0, 0, -50], keepClear: [[0, -50, 24]], sunDir: [20, 40, 20],
    cam: { from: [0, 9.2, -20], to: [0, 9.4, -18.5], look: [0, 8.6, -50], fov: 46 },
    actors: (t) => {
      const words = ['SUTARMIDJAN', 'WIRASENTANA', 'KUSUMAWARDHANA'];
      const n = t >= A(53) ? 3 : t >= A(52) ? 2 : 1;
      const lines = [{ t: 'NAMA ASLI:', size: 40, color: '#d7262b' }, ...words.map((w2, i) => ({ t: i < n ? w2 : ' ', size: 56 }))];
      return <>
        {[-5.2, 5.2].map((x) => <mesh key={x} position={[x, 4, -50.9]} castShadow><boxGeometry args={[0.9, 8, 0.9]} /><meshStandardMaterial color="#5a3a22" /></mesh>)}
        <SignPlane id={`ktp-${n}`} w={12} h={13} bg="#fdf6e3" border="#d7262b" position={[0, 9.2, -50]} ppu={44} lines={lines} />
        <Sparks position={v(0, 9.2, -49)} lf={t - A(51)} n={8} radius={7} />
        <Sparks position={v(0, 9.2, -49)} lf={t - A(52)} n={8} radius={7} color="#ff7a59" />
        <Sparks position={v(0, 9.2, -49)} lf={t - A(53)} n={10} radius={8} color="#ffffff" />
      </>;
    } },

  // 17 · Jago stares at his own name, dazed, "?" popping up
  { at: A(53) + 28, tod: 'day', focus: [6, 0, -44], keepClear: [[6, -44, 16]], sunDir: [-20, 40, 24],
    cam: orb([6, 0, -44], -0.3, 7, { ly: 4.1, fov: 42, push: 0.12 }),
    actors: (t) => <>
      <BlockyCharacter look={JAGO} expression="derp" action="headScratch" t={t} position={[6, 0, -44]} rotationY={-0.3} talking={false} />
      <QMark position={v(8.6, 7.4, -44)} ry={-0.3} t={t} />
      <QMark position={v(3.6, 8.2, -44)} ry={-0.3} t={t + 11} size={2} />
    </> },

  // 18 · "Satu orang teriak," Mas Bro points
  { at: A(54), tod: 'day', focus: [-5, 0, -42], keepClear: [[-5, -42, 16]], sunDir: [10, 40, 24],
    cam: orb([-5, 0, -42], 0.5, 15, { ly: 3.6, fov: 44, spin: -0.4 }),
    actors: (t) => <BlockyCharacter look={BRO} expression="laugh" action="point" t={t} position={[-5, 0, -42]} rotationY={0.3} /> },

  // 19 · "Hei, kamu!" ECU shout + bubble
  { at: A(57), tod: 'day', focus: [-5, 0, -42], keepClear: [[-5, -42, 16]], sunDir: [10, 40, 24],
    cam: orb([-5, 0, -42], 0.15, 7.4, { ly: 4.1, fov: 42, push: 0.12 }),
    actors: (t) => <>
      <BlockyCharacter look={BRO} expression="angry" action="talk" t={t} position={[-5, 0, -42]} rotationY={0.15} />
      <Bubble text="HEI, KAMU!" position={v(-8.2, 8.9, -42)} ry={0.3} scale={pop(t, A(57) + 2, A(59))} tail="r" bg="#fff3b0" />
    </> },

  // 20 · "Lima belas orang nengok." everybody's head snaps round at "nengok"
  { at: A(59), tod: 'day', focus: [0, 0, -52], keepClear: [[0, -52, 26]],
    cam: { from: [0, 11, -6], to: [0, 9, -14], look: [0, 4, -52], fov: 48 },
    actors: (t) => t < A(62)
      ? <Crowd key="away" seed="lima" count={16} area={[-14, 14, -70, -44]} t={t} minGap={4.4} lookAt={[0, 0, -120]} actions={['idle', 'talk', 'walk']} />
      : <>
          <Crowd key="toward" seed="lima" count={16} area={[-14, 14, -70, -44]} t={t} minGap={4.4} lookAt={[0, 0, -6]} actions={['idle', 'shrug', 'idle']} />
          <Sparks position={v(0, 12, -56)} lf={t - A(62)} n={12} radius={10} color="#ffffff" />
        </> },

  // 21 · "HUSS!" impact, crowd shoos
  { at: A(63), tod: 'day', focus: [0, 0, -46], keepClear: [[0, -46, 22]],
    cam: { from: [0, 8, -4], to: [0, 8, -10], look: [0, 8, -46], fov: 42 },
    actors: (t) => <>
      <Burst text="HUSS!" position={v(0, 8, -46)} scale={0.2 + 0.7 * sm((t - A(63)) / 6)} rz={-0.12} />
      <Sparks position={v(0, 8, -45)} lf={t - A(63)} n={14} radius={11} />
      <Crowd seed="huss" count={8} area={[-12, 12, -62, -52]} t={t} minGap={4.4} lookAt={[0, 0, -20]} actions={['panic', 'shrug']} />
    </> },

  // 22 · "Mbak Cantik lupa dia siapa." the camera circles her while "?" float up
  { at: A(64), tod: 'day', focus: [4, 0, -46], keepClear: [[4, -46, 16]], sunDir: [-20, 40, 24],
    cam: orb([4, 0, -46], -0.8, 13, { ly: 4.2, fov: 44, spin: 1.2, d2: 9 }),
    actors: (t) => <>
      <BlockyCharacter look={CANTIK} expression="worried" action="shrug" t={t} position={[4, 0, -46]} rotationY={-0.2} talking={false} />
      {[-3.4, 0.2, 3.6].map((dx, i) => <QMark key={i} position={v(4 + dx, 8.2 + (i % 2) * 1.3 + Math.max(0, t - A(66)) * 0.04, -46)} ry={0} t={t + i * 9} size={2.6} />)}
      <Bubble text="Aku... siapa?" position={v(8.8, 9.6, -45)} ry={-0.3} scale={pop(t, A(66), A(69))} tail="l" />
    </> },

  // 23 · "Mas Bro nangis di tengah jalan." ECU, then pull back to the stuck cars
  { at: A(69), tod: 'day', focus: [0, 0, -62], keepClear: [[0, -62, 26]], sunDir: [10, 40, 24],
    cam: orb([0, 0, -60], 0.1, 6.8, { ly: 3.4, fov: 44, d2: 30, h2: 7, push: 0.1 }),
    actors: (t) => <>
      <BlockyCharacter look={BRO} expression="crying" action="sit" t={t} position={[0, 0, -60]} rotationY={0.1} talking={false} />
      <Car position={[-6.5, 0, -76]} color="#c8282e" rotationY={Math.PI} />
      <Car position={[6.5, 0, -80]} color="#f2f2f2" rotationY={Math.PI} />
      <Burst text="TIIIN!" position={v(-4, 9, -70)} ry={0.2} rz={0.15} fill="#ffffff" ink="#d7262b" scale={t < A(72) + 4 ? 0 : 0.5 + 0.08 * Math.sin(t * 0.7)} />
      <Burst text="TIN TIN!" position={v(6, 10, -74)} ry={-0.2} rz={-0.1} scale={t < A(73) ? 0 : 0.5 + 0.08 * Math.sin(t * 0.8)} />
    </> },

  // 24 · "Gue lari ke balai kota." side tracking
  { at: A(75), tod: 'day', focus: [SW, 0, -80], keepClear: [[SW, -80, 26]], sunDir: [-30, 40, 20],
    cam: { from: [SW - 15, 6, -64], to: [SW - 15, 6, -100], look: [SW, 4, -66], lookTo: [SW, 4, -102], fov: 46 },
    actors: (t, lf) => <BlockyCharacter look={HERO} expression="scared" action="run" t={t} position={[SW, CY, -62 - lf * 0.7]} rotationY={FWD} /> },

  // 25 · "Di sana... ada papan" the hero reaches the plaza
  { at: A(80), tod: 'golden', focus: [60, 0, -460], shadowSize: 100, keepClear: [[50, -440, 16]],
    cam: { from: [36, 6, -400], to: [46, 6, -426], look: [60, 12, -472], fov: 52 },
    actors: (t, lf) => <>
      <PlazaSet t={t} />
      <BlockyCharacter look={HERO} expression="worried" action={lf < 22 ? 'run' : 'walk'} t={t} position={[46 + lf * 0.15, PY, -430 - lf * 0.5]} rotationY={ang([46, 0, -430], BOARD)} />
      <Crowd seed="plaza" count={14} area={[30, 110, -490, -440]} y={PY} t={t} minGap={5} lookAt={[58, 0, -440]} actions={['idle', 'talk', 'shrug']} />
    </> },

  // 26 · "pengumuman raksasa." tilt up the giant board
  { at: A(84), tod: 'golden', focus: [58, 0, -460], shadowSize: 90, keepClear: [[58, -446, 12]],
    cam: { from: [58, 2.2, -436], to: [58, 2.4, -440], look: [58, 5, -472], lookTo: [58, 20, -472], fov: 56 },
    actors: (t) => <>
      <PlazaSet t={t} />
      <BlockyCharacter look={HERO} expression="shocked" action="idle" t={t} position={[58, PY, -447]} rotationY={FWD} talking={false} />
    </> },

  // 27 · "MULAI HARI INI, NAMA PANGGILAN DISITA." portrait board fully in frame, lines appear as read, stamp slams down
  { at: A(86), tod: 'golden', focus: [58, 0, -462], shadowSize: 70,
    cam: { from: [53, 17, -430], to: [62, 17.4, -430], look: [58, 17, -472], fov: 48 },
    actors: (t) => <>
      <PlazaSet t={t} hall={false} />
      <Sparks position={v(58, 14, -470)} lf={t - A(91) - 10} n={14} radius={12} color="#ff5a4d" />
    </> },

  // 28 · "Tertanda..." signature line close up
  { at: A(92), tod: 'golden', focus: [58, 0, -462], shadowSize: 70,
    cam: { from: [58, 9.4, -440], to: [58, 9.6, -434], look: [58, 9, -472], fov: 48 },
    actors: (t) => <PlazaSet t={t} hall={false} /> },

  // 29 · "Pak Lurah." – he smirks on the balcony, nobody stops him
  { at: A(94), tod: 'golden', focus: [88, 0, -495], shadowSize: 70,
    cam: { from: [76, 5, -466], to: [82, 6.5, -476], look: [88, 14, -505], lookTo: [88, 13, -505], fov: 40 },
    actors: (t) => <>
      <PlazaSet t={t} />
      <BlockyCharacter look={LURAH} expression="smug" action="tPose" t={t} position={[88, 11.4, -505.2]} rotationY={0} talking={false} />
      <Bubble text="Hmph." position={v(94.5, 20, -503)} ry={0} scale={pop(t, A(94) + 8, A(95))} tail="l" />
    </> },

  // 30 · "Gue baca pelan-pelan..." eyes sweep the sign
  { at: A(95), tod: 'golden', focus: [58, 0, -455], shadowSize: 60, keepClear: [[58, -455, 14]], sunDir: [20, 30, -30],
    cam: orb(HERO_PLAZA, Math.PI, 6.8, { ly: 4.1, fov: 42, push: 0.1 }),
    actors: (t) => <>
      <Plaza position={[88, PY - 0.02, -440]} w={130} d={140} />
      <BlockyCharacter look={HERO} expression="neutral" action="idle" t={t} position={HERO_PLAZA} rotationY={Math.PI} headYaw={Math.sin((t - A(95)) * 0.11) * 0.55} talking={false} />
    </> },

  // 31 · "Terus gue sadar." dusk begins, sweat
  { at: A(98), tod: 'dusk', focus: [58, 0, -455], shadowSize: 60, keepClear: [[58, -455, 14]], sunDir: [20, 20, -30],
    cam: orb(HERO_PLAZA, Math.PI - 0.3, 7, { ly: 4.1, fov: 42, push: 0.16 }),
    actors: (t) => <>
      <Plaza position={[88, PY - 0.02, -440]} w={130} d={140} />
      <BlockyCharacter look={HERO} expression="worried" action="idle" t={t} position={HERO_PLAZA} rotationY={Math.PI - 0.3} talking={false} />
    </> },

  // 32 · "Nama panggilan gue... juga ikut" his own plaque shivers, then drops
  { at: A(101), tod: 'dusk', focus: [58, 0, -455], shadowSize: 60, keepClear: [[58, -455, 14]], sunDir: [20, 20, -30],
    cam: orb(HERO_PLAZA, Math.PI - 0.15, 16, { ly: 4.2, fov: 44, d2: 12, spin: 0.3 }),
    actors: (t) => {
      const lf2 = t - A(105), fall = lf2 > 0 ? 0.5 * 0.07 * lf2 * lf2 : 0;
      return <>
        <Plaza position={[88, PY - 0.02, -440]} w={130} d={140} />
        <BlockyCharacter look={HERO} expression="worried" action="idle" t={t} position={HERO_PLAZA} rotationY={Math.PI - 0.15} talking={false} />
        <NameTag text="Kuning" position={[58 + Math.sin(t * 1.7) * (t > A(103) ? 0.25 : 0), Math.max(1.2, 7.4 - fall), -452]} ry={Math.PI - 0.15} spin={lf2 > 0 ? lf2 * 0.18 : 0} color="#fff3b0" />
      </>;
    } },

  // 33 · "HILANG." ECU, the plaque shatters
  { at: A(106), tod: 'dusk', focus: [58, 0, -455], shadowSize: 60, keepClear: [[58, -455, 14]], sunDir: [20, 20, -30],
    cam: orb(HERO_PLAZA, Math.PI + 0.1, 7, { ly: 4.1, fov: 42, push: 0.14 }),
    actors: (t) => <>
      <Plaza position={[88, PY - 0.02, -440]} w={130} d={140} />
      <BlockyCharacter look={HERO} expression="shocked" action="idle" t={t} position={HERO_PLAZA} rotationY={Math.PI + 0.1} talking={false} />
      <Sparks position={v(58, 8.5, -452)} lf={t - A(106) - 2} n={12} radius={6} color="#fff3b0" />
    </> },

  // 34 · "Semua orang menatap gue." the plaza fills and every head turns
  { at: A(107), tod: 'dusk', focus: [58, 0, -430], shadowSize: 80, keepClear: [[58, -452, 12]], sunDir: [20, 20, -30],
    cam: { from: [58, 6.5, -468], to: [58, 5.5, -458], look: [58, 4.5, -420], fov: 48 },
    actors: (t) => <>
      <Plaza position={[88, PY - 0.02, -440]} w={130} d={140} />
      <BlockyCharacter look={HERO} expression="scared" action="idle" t={t} position={HERO_PLAZA} rotationY={0} talking={false} />
      {t < A(109)
        ? <Crowd key="a" seed="stareplaza" count={28} area={[32, 84, -440, -394]} y={PY} t={t} minGap={5} lookAt={[58, 0, -380]} actions={['idle', 'talk', 'idle']} />
        : <Crowd key="b" seed="stareplaza" count={28} area={[32, 84, -440, -394]} y={PY} t={t} minGap={5} lookAt={[58, 0, -452]} actions={['idle', 'shrug', 'idle']} />}
    </> },

  // 35 · "Ada yang bisik," two neighbours whisper
  { at: A(111), tod: 'dusk', focus: [50, 0, -430], shadowSize: 60, keepClear: [[50, -430, 14]], sunDir: [20, 20, -30],
    cam: orb([50, PY, -430], 0.3, 15, { ly: 3.8, fov: 44, spin: -0.3 }),
    actors: (t) => <>
      <Plaza position={[88, PY - 0.02, -440]} w={130} d={140} />
      <BlockyCharacter look={HAJI} expression="worried" action="talk" t={t} position={[47.8, PY, -430]} rotationY={0.8} headYaw={-0.5} />
      <BlockyCharacter look={BOSS} expression="shocked" action="idle" t={t} position={[52.4, PY, -430]} rotationY={-0.2} headYaw={0.5} phase={2} talking={false} />
      <Bubble text="psst... psst..." position={v(44.4, 11.5, -430)} ry={0.3} scale={pop(t, A(111) + 4, A(114))} tail="r" bg="#e6f0ff" />
    </> },

  // 36 · "Dia... siapa" ECU whisperer
  { at: A(114), tod: 'dusk', focus: [50, 0, -430], shadowSize: 60, keepClear: [[50, -430, 14]], sunDir: [20, 20, -30],
    cam: orb([47.8, PY, -430], 0.2, 7, { ly: 4.1, fov: 42, push: 0.1 }),
    actors: (t) => <>
      <Plaza position={[88, PY - 0.02, -440]} w={130} d={140} />
      <BlockyCharacter look={HAJI} expression="worried" action="talk" t={t} position={[47.8, PY, -430]} rotationY={0.2} />
    </> },

  // 37 · "namanya?" ECU the listener
  { at: A(116), tod: 'dusk', focus: [50, 0, -430], shadowSize: 60, keepClear: [[50, -430, 14]], sunDir: [20, 20, -30],
    cam: orb([52.4, PY, -430], -0.2, 7, { ly: 4.3, fov: 42, push: 0.1 }),
    actors: (t) => <>
      <Plaza position={[88, PY - 0.02, -440]} w={130} d={140} />
      <BlockyCharacter look={BOSS} expression="shocked" action="idle" t={t} position={[52.4, PY, -430]} rotationY={-0.2} talking={false} />
      <QMark position={v(55.4, 8.2, -430)} ry={-0.2} t={t} />
    </> },

  // 38 · "Dan gue... nggak tahu." final ECU, slow push, fade to black
  { at: A(117), tod: 'dusk', focus: [58, 0, -455], shadowSize: 60, keepClear: [[58, -455, 14]], sunDir: [20, 20, -30],
    cam: orb(HERO_PLAZA, Math.PI, 7.4, { ly: 4.1, fov: 42, push: 0.22 }),
    fx: (t, lf, len) => ({ color: '#000000', opacity: sm((lf - (len - 22)) / 18) }),
    actors: (t) => <>
      <Plaza position={[88, PY - 0.02, -440]} w={130} d={140} />
      <BlockyCharacter look={HERO} expression={t < A(120) ? 'shocked' : 'sad'} action="idle" t={t} position={HERO_PLAZA} rotationY={Math.PI} talking={false} />
    </> },
];

const NEXT = (i: number) => (i + 1 < SHOTS.length ? SHOTS[i + 1].at : TOTAL);

const WORDS: WordTiming[] = TW.map((w) => {
  const clean = w.word.replace(/["“”]/g, '');
  return { word: w.emphasis ? clean : clean.toLowerCase(), startFrame: w.startFrame, endFrame: w.endFrame };
});

const Exposure: React.FC<{ v: number }> = ({ v: ex }) => {
  const gl = useThree((s) => s.gl);
  useEffect(() => { gl.toneMapping = THREE.NeutralToneMapping; gl.toneMappingExposure = ex; }, [gl, ex]);
  gl.toneMapping = THREE.NeutralToneMapping; gl.toneMappingExposure = ex;
  return null;
};

export const BlockyStory: React.FC = () => {
  const frame = useCurrentFrame();
  let i = 0;
  while (i + 1 < SHOTS.length && frame >= SHOTS[i + 1].at) i++;
  const s = SHOTS[i];
  const len = NEXT(i) - s.at, lf = frame - s.at;
  const night = s.tod === 'night' || s.tod === 'dusk';
  const fx = s.fx?.(frame, lf, len);
  return (
    <AbsoluteFill style={{ background: '#000' }}>
      <Audio src={staticFile('voiceover.mp3')} />
      <AbsoluteFill style={{ filter: night ? 'saturate(1.12) contrast(1.04) brightness(1.06)' : 'saturate(1.08) contrast(1.05) brightness(1.02)' }}>
        <ThreeCanvas width={1080} height={1920} shadows={IP.shadows ?? true} dpr={IP.dpr ?? 0.6667} gl={{ antialias: IP.aa ?? true }}>
          <Exposure v={LIGHT[s.tod].exposure} />
          <City tod={s.tod} party={s.party} focus={s.focus} sunDir={s.sunDir} shadowSize={s.shadowSize ?? 45} t={frame}
            keepClear={[...(s.keepClear ?? []), [s.cam.from[0], s.cam.from[2], 8], [s.cam.to[0], s.cam.to[2], 8]]} />
          <StoryCamera {...s.cam} p={lf / len} t={frame} />
          {s.actors(frame, lf, len, s.cam.from)}
        </ThreeCanvas>
      </AbsoluteFill>
      <AbsoluteFill style={{ background: 'radial-gradient(ellipse 85% 70% at 50% 48%, rgba(0,0,0,0) 60%, rgba(0,0,0,0.22) 100%)', pointerEvents: 'none' }} />
      <WordSubtitles words={WORDS} />
      {fx && fx.opacity > 0.001 && <AbsoluteFill style={{ background: fx.color, opacity: fx.opacity, pointerEvents: 'none' }} />}
    </AbsoluteFill>
  );
};
