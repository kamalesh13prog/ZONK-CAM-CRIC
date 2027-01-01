export type CommentaryEventType =
  | 'match_start'
  | 'new_batter'
  | 'bowler_intro'
  | 'delivery'
  | 'dot'
  | 'single'
  | 'double'
  | 'three'
  | 'four'
  | 'six'
  | 'wicket'
  | 'catch'
  | 'run_out'
  | 'wide'
  | 'no_ball'
  | 'maiden'
  | 'partnership_50'
  | 'fifty'
  | 'century'
  | 'five_for'
  | 'innings_break'
  | 'match_result';

export interface CommentaryLine {
  id: number;
  type: CommentaryEventType;
  text: string;
  overTag: string;
}

export interface CommentaryContext {
  batter?: string;
  bowler?: string;
  delivery?: string;
  runs?: number;
  rrr?: number | null;
  summary?: string;
  overTag?: string;
}

/**
 * 100% original dynamic contextual cricket commentary engine.
 * Supports Short/Detailed verbosity, Mute toggle, and anti-repetition rolling memory.
 */
export class CommentaryEngine {
  private muted = false;
  private detailed = true;
  private readonly feed: CommentaryLine[] = [];
  private readonly recentIndices = new Map<CommentaryEventType, number[]>();
  private seq = 1;

  setMuted(muted: boolean): void {
    this.muted = muted;
  }

  isMuted(): boolean {
    return this.muted;
  }

  setDetailed(detailed: boolean): void {
    this.detailed = detailed;
  }

  getFeed(limit = 30): CommentaryLine[] {
    return this.feed.slice(0, limit);
  }

  getLatest(): CommentaryLine | null {
    return this.feed[0] ?? null;
  }

  clear(): void {
    this.feed.length = 0;
  }

  emit(type: CommentaryEventType, ctx: CommentaryContext): CommentaryLine {
    const b = ctx.batter ?? 'The batter';
    const bw = ctx.bowler ?? 'The bowler';
    const del = ctx.delivery ?? 'delivery';

    const pool: string[] = (() => {
      switch (type) {
        case 'match_start':
          return [
            `Welcome to ZONK CAM International Stadium! Players are in position and we are ready for play.`,
            `Fresh pitch, roaring stands, and a thrilling contest ahead as ${bw} takes the new ball.`,
          ];
        case 'new_batter':
          return [
            `${b} strides out to the middle, looking to build a key partnership.`,
            `New batter at the crease: ${b} takes guard calmly.`,
          ];
        case 'bowler_intro':
          return [
            `${bw} returns to the attack, eyes locked on the stumps.`,
            `Bowling change: ${bw} has the ball and sets the field.`,
          ];
        case 'dot':
          return [
            `Tight ${del} from ${bw}; ${b} blocks it firmly with a dead bat.`,
            `Good discipline — dot ball, pressure quietly building on ${b}.`,
            `${b} watches it carefully and lets the ball go harmlessly.`,
          ];
        case 'single':
          return [
            `Soft hands from ${b}, nudged into the gap for a brisk single.`,
            `Smart strike rotation! ${b} works ${bw} away for one.`,
          ];
        case 'double':
          return [
            `Crisp placement! Hard running earns ${b} a couple of runs.`,
            `Driven into space — they hustle back comfortably for two.`,
          ];
        case 'three':
          return [
            `Timed nicely into the deep; superb running yields three runs!`,
            `Fielder slides at the rope to save four — three added to the tally.`,
          ];
        case 'four':
          return [
            `Glorious shot! ${b} pierces the infield and it races to the fence for FOUR!`,
            `Classy timing off ${bw}! The outfield is lightning quick — FOUR runs!`,
            `Punished! ${b} cashes in on the ${del} and finds the boundary rope.`,
          ];
        case 'six':
          return [
            `MASSIVE SIX! ${b} launches ${bw} high into the night sky — straight over the rope!`,
            `Out of the ground! Pure sweet-spot power from ${b} for SIX!`,
            `No need to run! ${b} sends the ${del} soaring into the roaring stands!`,
          ];
        case 'wicket':
          return [
            `TIMBER! ${bw} shatters the woodwork! Huge breakthrough as ${b} departs!`,
            `WHAT A DELIVERY! Clean through the gate and the bails fly everywhere!`,
            `Stumps rattled! The crowd erupts as ${bw} claims a vital wicket!`,
          ];
        case 'catch':
          return [
            `IN THE AIR… TAKEN! Sharp safe hands send ${b} walking back!`,
            `Caught! ${bw} forces the mistake and the fielding unit celebrates!`,
          ];
        case 'run_out':
          return [
            `DIRECT HIT! Caught short of the crease — RUN OUT!`,
            `Panic in the middle and the throw nails the stumps!`,
          ];
        case 'wide':
          return [
            `Strayed off line — umpire stretches both arms: wide ball.`,
            `Too wide from ${bw}; extra run gifted to the batting side.`,
          ];
        case 'no_ball':
          return [
            `Overstepped! No ball called — FREE HIT coming up!`,
            `Costly mistake from ${bw}! Free hit on the very next delivery.`,
          ];
        case 'maiden':
          return [
            `Superb maiden over from ${bw}! Not a single run conceded.`,
            `Six dots in a row — relentless pressure from ${bw}!`,
          ];
        case 'partnership_50':
          return [
            `Fifty partnership! Calm accumulation putting the batting side in command.`,
            `Great stand in the middle — 50 runs added together!`,
          ];
        case 'fifty':
          return [
            `Half-century for ${b}! Raises the bat to a warm ovation!`,
            `Well-earned FIFTY from ${b} under real match pressure!`,
          ];
        case 'century':
          return [
            `HUNDRED! A magnificent century from ${b} — the stadium rises!`,
            `Pure class! ${b} reaches three figures with a memorable knock!`,
          ];
        case 'five_for':
          return [
            `FIVE-WICKET HAUL for ${bw}! An unforgettable spell of bowling!`,
            `${bw} raises the ball after completing a brilliant five-for!`,
          ];
        case 'innings_break':
          return [
            `End of the innings! ${ctx.summary ?? 'Teams switch roles for the chase.'}`,
          ];
        case 'match_result':
          return [
            `What a finish! ${ctx.summary ?? 'Match complete!'}`,
          ];
        default:
          return [`${bw} runs in with a ${del} to ${b}.`];
      }
    })();

    // Anti-repetition index picker
    const used = this.recentIndices.get(type) ?? [];
    const avail = pool.map((_, i) => i).filter((i) => !used.includes(i));
    const pick = avail.length > 0 ? avail[Math.floor(Math.random() * avail.length)] : 0;
    this.recentIndices.set(type, [...used.slice(-Math.max(1, pool.length - 1)), pick]);

    let text = pool[pick];
    if (this.detailed && ctx.rrr !== undefined && ctx.rrr !== null && (type === 'four' || type === 'six' || type === 'dot' || type === 'wicket')) {
      text += ` (Req RR: ${ctx.rrr.toFixed(2)})`;
    }
    const line: CommentaryLine = {
      id: this.seq++,
      type,
      text,
      overTag: ctx.overTag ?? '',
    };
    this.feed.unshift(line);
    if (this.feed.length > 40) this.feed.pop();
    return line;
  }
}
