import airportLounge from "./music/airport-lounge.mp3" with { type: "file" };
import bossaAntigua from "./music/bossa-antigua.mp3" with { type: "file" };
import bossaBossa from "./music/bossabossa.mp3" with { type: "file" };
import daybreak from "./music/daybreak.mp3" with { type: "file" };
import discoLounge from "./music/disco-lounge.mp3" with { type: "file" };
import gymnopedie from "./music/gymnopedie-no-1.mp3" with { type: "file" };
import leopardPrintElevator from "./music/leopard-print-elevator.mp3" with { type: "file" };
import lobbyTime from "./music/lobby-time.mp3" with { type: "file" };
import localForecast from "./music/local-forecast-elevator.mp3" with { type: "file" };
import meditation from "./music/meditation-impromptu-01.mp3" with { type: "file" };
import sambaIsobel from "./music/samba-isobel.mp3" with { type: "file" };
import yourCall from "./music/your-call.mp3" with { type: "file" };

export type Song = { title: string; src: string };
type Channel = { name: string; songs: Song[] };

/** All by Kevin MacLeod. His licence asks for his name wherever these are heard, so the radio shows it. */
export const CREDIT = "Kevin MacLeod, CC BY 4.0";
export const CHANNELS: Channel[] = [
  { name: "Elevator", songs: [{ title: "Local Forecast - Elevator", src: localForecast }, { title: "Lobby Time", src: lobbyTime }, { title: "Airport Lounge", src: airportLounge }] },
  { name: "Bossa", songs: [{ title: "BossaBossa", src: bossaBossa }, { title: "Samba Isobel", src: sambaIsobel }, { title: "Bossa Antigua", src: bossaAntigua }] },
  { name: "On hold", songs: [{ title: "Your Call", src: yourCall }, { title: "Leopard Print Elevator", src: leopardPrintElevator }, { title: "Disco Lounge", src: discoLounge }] },
  { name: "Quiet", songs: [{ title: "Gymnopedie No. 1", src: gymnopedie }, { title: "Daybreak", src: daybreak }, { title: "Meditation Impromptu 01", src: meditation }] },
];

/** Past the end of the dial, where the needle can't normally go. */
const PARTY = { number: CHANNELS.length + 1, channel: "Party", song: { title: "Disco Lounge", src: discoLounge } };

const KEY = "muzakChannel";
/** Under a conversation, not over it. */
const LEVEL = 0.35;
/** Seconds of hiss between two channels. */
const HISS = 0.35;
/** Hertz, the highest you hear of it: in the office, and with next to nothing getting through. */
const [CLEAR, MUFFLED] = [5200, 500];
/** Seconds it takes to follow you out of the office or back in, more or less. */
const EASE = 0.6;

type Speakers = { context: AudioContext; player: HTMLAudioElement; volume: GainNode; walls: BiquadFilterNode; distance: GainNode; hiss: AudioBuffer };

/** What the ceiling plays, the same everywhere in the office and nowhere else. The radio picks the channel, and this browser remembers it. */
export class Muzak {
  /** One past the last channel is off. */
  private at = Number(localStorage.getItem(KEY) ?? 0);
  private track = 0;
  private allowed = false;
  private muted = false;
  private heard = 1;
  private speakers: Speakers | null = null;
  private partying = false;

  constructor(private readonly on: { changed: () => void; trouble: (message: string) => void }) {
    this.shuffle();
  }

  /** Null when the radio is off. */
  get playing(): { number: number; channel: string; song: Song } | null {
    if (this.partying) return PARTY;
    const channel = CHANNELS[this.at];
    return channel ? { number: this.at + 1, channel: channel.name, song: channel.songs[this.track]! } : null;
  }

  /** Browsers allow no sound until you've clicked or pressed something. Does nothing the second time. */
  start() {
    if (this.allowed) return;
    this.allowed = true;
    this.play();
  }

  next() {
    this.allowed = true;
    this.partying = false;
    this.at = (this.at + 1) % (CHANNELS.length + 1);
    localStorage.setItem(KEY, String(this.at));
    this.shuffle();
    this.play(HISS);
    this.on.changed();
  }

  /** Takes over from whatever is on, or from nothing, and gives it back afterwards. */
  party(on: boolean) {
    if (on === this.partying) return;
    this.partying = on;
    this.play(HISS);
    this.on.changed();
  }

  /** Silent while the microphone is on, or the agents would be sent the lyrics. */
  mute(muted: boolean) {
    this.muted = muted;
    this.level(0);
  }

  /** How much of the office gets through to you, from 0 to 1. The song goes on without you. */
  hear(heard: number) {
    if (heard === this.heard) return;
    this.heard = heard;
    if (!this.speakers) return;
    const { context, walls, distance } = this.speakers;
    distance.gain.setTargetAtTime(heard, context.currentTime, EASE);
    walls.frequency.setTargetAtTime(MUFFLED + (CLEAR - MUFFLED) * heard, context.currentTime, EASE);
  }

  private shuffle() {
    this.track = Math.floor(Math.random() * (CHANNELS[this.at]?.songs.length ?? 1));
  }

  private play(hiss = 0) {
    const { playing } = this;
    if (!playing) return this.speakers?.player.pause();
    const { context, player, distance, hiss: noise } = (this.speakers ??= this.wire());
    if (hiss && !this.muted) {
      const source = new AudioBufferSourceNode(context, { buffer: noise });
      source.connect(new GainNode(context, { gain: LEVEL * 0.12 })).connect(distance);
      source.start(0, 0, hiss);
    }
    this.level(hiss);
    player.src = playing.song.src;
    player.play().catch((error: Error) => {
      if (error.name !== "AbortError") this.on.trouble(`The radio can't play ${playing.song.title}: ${error.message}`); // aborted: you'd already turned the dial again
    });
  }

  /** Up to where it should be, after this many seconds of nothing. */
  private level(after: number) {
    if (!this.speakers) return;
    const { context, volume } = this.speakers;
    const now = context.currentTime;
    volume.gain.cancelScheduledValues(now);
    if (after) volume.gain.setValueAtTime(0, now);
    volume.gain.setTargetAtTime(this.muted ? 0 : LEVEL, now + after, 0.05);
  }

  /** Small speakers in a ceiling: no bass, no sparkle. */
  private wire(): Speakers {
    const context = new AudioContext();
    const player = new Audio();
    player.onended = () => {
      if (!this.partying) this.track = (this.track + 1) % CHANNELS[this.at]!.songs.length;
      this.play();
      this.on.changed();
    };
    const volume = new GainNode(context, { gain: 0 }), distance = new GainNode(context, { gain: this.heard });
    const walls = new BiquadFilterNode(context, { type: "lowpass", frequency: MUFFLED + (CLEAR - MUFFLED) * this.heard });
    new MediaElementAudioSourceNode(context, { mediaElement: player })
      .connect(new BiquadFilterNode(context, { type: "highpass", frequency: 170 }))
      .connect(walls)
      .connect(volume)
      .connect(distance)
      .connect(context.destination);
    const hiss = new AudioBuffer({ length: context.sampleRate * HISS, sampleRate: context.sampleRate });
    hiss.getChannelData(0).forEach((_, i, samples) => (samples[i] = Math.random() * 2 - 1));
    return { context, player, volume, walls, distance, hiss };
  }
}
