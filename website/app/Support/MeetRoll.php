<?php

namespace App\Support;

use App\Models\Learn\ClassTime;
use App\Models\Learn\GoogleAccount;
use App\Models\Learn\Meet;
use App\Models\Learn\MeetDay;
use App\Models\Learn\MeetGuest;
use App\Models\Learn\Notice;
use App\Models\Learn\RollCall;
use App\Models\Learn\Student;
use Carbon\CarbonImmutable;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

/** The roll of a class held on Google Meet, filled in from who was in it. What a teacher or the office marks stays. */
class MeetRoll
{
    public const WHO = 'Google Meet';

    // Less than so much of its time in the room was no class.
    private const LEAST = 600;

    // Google may need a little to write down that it is over.
    private const AFTER = 5;

    /** Here: in the class for at least so many percent of it. */
    public static function need(): int
    {
        return (int) (Learn::raw('meet_need') ?? 75);
    }

    /** Late: came so many minutes after it began. */
    public static function late(): int
    {
        return (int) (Learn::raw('meet_late') ?? 10);
    }

    /** The classes of today and yesterday that are over and not read yet. Every five minutes, from deploy/update.sh. */
    public static function due(): int
    {
        if (! Google::ready()) {
            return 0;
        }
        $n = 0;
        foreach (ClassTime::days(ClassTime::query(), today()->subDay(), 2) as $date => $classes) {
            $rooms = Meet::among($classes);
            foreach ($classes as $class) {
                $meet = $rooms[$class->link] ?? null;
                $end = self::moment($date, $class->ends_at);
                if (! $meet?->is_auto || $class->off || $end->addMinutes(self::AFTER)->isFuture() || MeetDay::at($class, $date)?->updated_at->gte($end)) {
                    continue;
                }
                // Perhaps it is held later on that day: after the first hour it is asked about only once an hour.
                if ($end->lt(now()->subHour()) && ! Cache::add("learn-meet-$class->id-$date", 1, 3500)) {
                    continue;
                }
                $n += rescue(fn () => self::read($class, $meet, $date) ? 1 : 0, 0, fn ($e) => ! $e instanceof GoogleEnded);
            }
        }

        return $n;
    }

    /** Asks Google who was in the class of this day and marks the roll. Null when it was not held there, or is still going on at another hour. */
    public static function read(ClassTime $class, Meet $meet, string $date): ?MeetDay
    {
        $account = $meet->account() ?? throw new GoogleEnded;
        $day = CarbonImmutable::parse($date)->startOfDay();
        $guests = collect(Google::guests($account, $meet->space, $day, $day->addDay(), true))->filter(fn ($g) => $g['parts']);
        $known = GoogleAccount::whereIn('google_id', $guests->where('is_signed_in', true)->pluck('who'))->get()->keyBy('google_id');
        $held = self::held($guests, $known, $class, $meet, $date);
        if (! $held) {
            return null;
        }

        return Cache::lock("learn-meet-read-$class->id-$date", 60)->block(30, function () use ($class, $date, $guests, $known, $held) {
            $one = DB::transaction(function () use ($class, $date, $guests, $known, $held) {
                $one = MeetDay::at($class, $date) ?? new MeetDay(['class_id' => $class->id, 'day' => $date]);
                $one->fill(['subject_id' => $class->subject_id, 'from' => $held[0], 'till' => $held[1]])->save();
                $one->touch();
                $had = $one->guests()->get()->keyBy('who');
                foreach ($guests as $g) {
                    $of = $known[$g['who']] ?? null;
                    $guest = $had[$g['who']] ?? $one->guests()->make(['who' => $g['who']]);
                    $guest->fill(['is_signed_in' => $g['is_signed_in'], 'name' => $g['name'], 'parts' => $g['parts'], 'student_id' => $of?->student_id ?? $guest->student_id, 'is_teacher' => (bool) $of?->teacher_id])->save();
                }

                return $one->unsetRelations();
            });
            self::fill($one, $class);

            return $one;
        });
    }

    /**
     * What of the class counts: from when its teacher came, and not before its hour, until the teacher left or the hour was over.
     *
     * @return array{0: CarbonImmutable, 1: CarbonImmutable}|null
     */
    private static function held(Collection $guests, Collection $known, ClassTime $class, Meet $meet, string $date): ?array
    {
        $teachers = $guests->filter(fn ($g) => $known[$g['who']]?->teacher_id ?? null);
        $parts = ($teachers->isEmpty() ? $guests : $teachers)->flatMap(fn ($g) => $g['parts'])->all();
        $at = fn (array $of) => [CarbonImmutable::createFromTimestamp($of[0][0], config('app.timezone')), CarbonImmutable::createFromTimestamp(end($of)[1], config('app.timezone'))];
        [$start, $end] = [self::moment($date, $class->starts_at), self::moment($date, $class->ends_at)];
        $in = MeetDay::join($parts, $start->getTimestamp(), $end->getTimestamp());
        if ($in && MeetDay::seconds($in) >= min(self::LEAST, $end->diffInSeconds($start, true) / 2)) {
            return $at($in);
        }
        // At another hour of the day. Only in the room made for this class, and when it is over.
        $all = MeetDay::join($parts, 0, PHP_INT_MAX);

        return $meet->class_id === $class->id && $guests->doesntContain('in', true) && MeetDay::seconds($all) >= self::LEAST ? $at($all) : null;
    }

    /** Marks everyone, or again those whom nobody has marked by hand. */
    private static function fill(MeetDay $one, ClassTime $class): void
    {
        $call = RollCall::where('class_id', $class->id)->whereDate('day', $one->day)->first();
        if ($call && $one->roll_call_id !== $call->id) {
            return; // called by hand
        }
        $students = $class->subject->studying()->when($class->batch_id, fn ($q) => $q->where('batch_id', $class->batch_id))->get();
        $unknown = $one->unknown()->count();
        $who = ['name' => $class->subject->names(), 'day' => $one->day->toDateString(), 'go' => ['call', $class->id, $one->day->toDateString()]];
        // Nobody is known: the teacher says who they are first, or calls the roll.
        if ($students->isEmpty() || (! $call && $unknown && $one->guests->whereNotNull('student_id')->isEmpty())) {
            $students->isEmpty() || Notice::nudge('teacher', $class->takers()->pluck('id'), 'guests', $who, "guests-$one->id");

            return;
        }
        if ($call) {
            // Once the teacher has saved it, only they change it.
            $call->who === self::WHO && $students->each(fn (Student $s) => self::mark($one, $s->id));

            return;
        }
        DB::transaction(function () use ($one, $class, $students) {
            $call = RollCall::createOrFirst(['class_id' => $class->id, 'day' => $one->day->toDateString()], ['subject_id' => $class->subject_id, 'starts_at' => $class->starts_at, 'who' => self::WHO]);
            // Called by hand at this very moment: that stays.
            if ($call->wasRecentlyCreated) {
                $call->students()->sync($students->mapWithKeys(fn (Student $s) => [$s->id => ['state' => self::state($one, $s->id)]])->all());
                $one->update(['roll_call_id' => $call->id]);
            }
        });
        $one->roll_call_id && Notice::nudge('teacher', $class->takers()->pluck('id'), 'rolled', $who + ['unknown' => $unknown], "rolled-$one->id");
    }

    /** What a trainee was: here, late or absent. */
    public static function state(MeetDay $one, int $student): string
    {
        $parts = $one->partsOf($student);
        if (! $parts || 100 * MeetDay::seconds($parts) < self::need() * ($one->till->getTimestamp() - $one->from->getTimestamp())) {
            return 'a';
        }

        return $parts[0][0] > $one->from->getTimestamp() + 60 * self::late() ? 'l' : 'p';
    }

    /** Marks one trainee again, when something new is known and nobody has marked them by hand. */
    private static function mark(MeetDay $one, int $student): void
    {
        $call = $one->call;
        $was = $call?->students()->whereKey($student)->first()?->pivot->state;
        $now = self::state($one, $student);
        if (! $call || $was === $now || $call->changes()->where('student_id', $student)->where('who', '!=', self::WHO)->exists()) {
            return;
        }
        $call->students()->syncWithoutDetaching([$student => ['state' => $now]]);
        $was && $call->changes()->create(['student_id' => $student, 'was' => $was, 'now' => $now, 'why' => '', 'who' => self::WHO]);
    }

    /** One who was in the class is this trainee, or none of them. With a Google account they are known from now on. */
    public static function match(MeetGuest $guest, ?Student $student): void
    {
        $was = $guest->student_id;
        $guest->update(['student_id' => $student?->id, 'is_out' => ! $student]);
        if ($guest->is_signed_in) {
            GoogleAccount::where('google_id', $guest->who)->where('is_matched', true)->delete();
            $student && GoogleAccount::firstOrCreate(['google_id' => $guest->who], ['student_id' => $student->id, 'name' => $guest->name, 'is_matched' => true]);
        }
        self::again($guest->meeting->unsetRelations(), [$was, $student?->id]);
    }

    /** A trainee has connected this account: the classes of the last days they were in with it count. */
    public static function connected(GoogleAccount $account): void
    {
        $guests = MeetGuest::where('who', $account->google_id)->where(fn ($q) => $q->whereNull('student_id')->orWhere('student_id', '!=', $account->student_id))
            ->whereHas('meeting', fn ($q) => $q->where('day', '>=', today()->subDays(14)->toDateString()))->with('meeting')->get();
        foreach ($guests as $guest) {
            $was = $guest->student_id;
            $guest->update(['student_id' => $account->student_id, 'is_out' => false]);
            $one = $guest->meeting->unsetRelations();
            // Once the teacher has saved it, only they change it.
            self::again($one, $one->call && $one->call->who !== self::WHO ? [] : [$was, $account->student_id]);
        }
    }

    /** @param  array<int|null>  $students */
    private static function again(MeetDay $one, array $students): void
    {
        // As it was on that day, with who stood in.
        $class = ClassTime::days(ClassTime::whereKey($one->class_id), $one->day, 1)->first()->first();
        if (! $one->roll_call_id && $class) {
            self::fill($one, $class);
        }
        foreach (array_unique(array_filter($students)) as $id) {
            $one->unsetRelation('call');
            self::mark($one, $id);
        }
    }

    private static function moment(string $date, string $clock): CarbonImmutable
    {
        return CarbonImmutable::parse("$date $clock");
    }
}
