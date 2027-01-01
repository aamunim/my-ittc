<?php

namespace App\Models\Learn;

use App\Support\Learn;
use App\Support\Local;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Cache;

/** Something new, told to a trainee or a teacher in the LMS. */
class Notice extends Model
{
    public const UPDATED_AT = null;

    // They are kept for so many days.
    private const DAYS = 90;

    protected $table = 'learn_notices';

    protected $guarded = [];

    protected function casts(): array
    {
        return ['data' => 'array', 'read_at' => 'datetime'];
    }

    /**
     * Tells trainees or teachers. The names in the data are [Bangla, English], and "go" is [page, id].
     *
     * @param  iterable<int>  $ids
     */
    public static function tell(string $to, iterable $ids, string $kind, array $data, ?string $once = null): void
    {
        $row = ['kind' => $kind, 'data' => json_encode($data), 'once' => $once, 'created_at' => now()];
        foreach (collect($ids)->unique()->chunk(200) as $some) {
            static::insertOrIgnore($some->map(fn ($id) => [$to.'_id' => $id] + $row)->values()->all());
        }
    }

    /**
     * The same, but only those who have not been told it: also teachers, whom the table itself does not guard.
     *
     * @return array<int> those told now
     */
    public static function nudge(string $to, iterable $ids, string $kind, array $data, string $once): array
    {
        return Cache::lock("learn-nudge-$once", 20)->block(10, function () use ($to, $ids, $kind, $data, $once) {
            $new = collect($ids)->unique()->diff(static::where('once', $once)->whereNotNull($to.'_id')->pluck($to.'_id'))->values()->all();
            self::tell($to, $new, $kind, $data, $once);

            return $new;
        });
    }

    public static function of(Student|Teacher $who): Builder
    {
        return static::where($who->isTeacher() ? 'teacher_id' : 'student_id', $who->id);
    }

    /** Work that ends tomorrow and is not handed in: said once, when the trainee or their app comes by. */
    public static function remind(Student $me): void
    {
        foreach (Task::waiting($me)->get()->filter(fn (Task $task) => $task->due_on->isTomorrow()) as $task) {
            self::tell('student', [$me->id], 'due', ['name' => $task->names(), 'go' => ['task', $task->id]], "due-$task->id-".$task->due_on->format('ymd'));
        }
        self::of($me)->where('created_at', '<', now()->subDays(self::DAYS))->delete();
    }

    public function words(): string
    {
        $name = $this->pick('name');

        return match ($this->kind) {
            'task' => __('New assignment: :name', ['name' => $name]),
            'observed' => __('Your class was observed: :name', ['name' => $name]),
            'result' => __('In-course marks are published: :name', ['name' => $name]),
            'quiz' => __('New quiz: :name', ['name' => $name]),
            'due' => __('Last day tomorrow: :name', ['name' => $name]),
            'marks' => __('Your marks are published: :name', ['name' => $name]),
            'back' => __('The teacher sent your work back: :name', ['name' => $name]),
            'answer' => __('Your question has an answer: :name', ['name' => $name]),
            'question' => __('A new question in :name', ['name' => $name]),
            'off' => __('Class cancelled: :name, :day', ['name' => $name, 'day' => $this->day()]),
            'held' => __('The class will be held after all: :name, :day', ['name' => $name, 'day' => $this->day()]),
            'moved' => $this->moved($name),
            'later' => __('Class postponed, the new day will be told: :name, :day', ['name' => $name, 'day' => $this->day()]),
            'unmoved' => __('The class is at its usual time again: :name, :day, :time', ['name' => $name, 'day' => $this->day(), 'time' => ClassTime::time($this->data['at'])]),
            'found' => __('You held a class on another day. Which one was it? :name, :day', ['name' => $name, 'day' => $this->day()]),
            'cover' => __('You take this class in place of another teacher: :name, :day', ['name' => $name, 'day' => $this->day()]),
            'uncover' => __('You need not take this class any more: :name, :day', ['name' => $name, 'day' => $this->day()]),
            'covered' => __('Another teacher takes your class: :name, :day', ['name' => $name, 'day' => $this->day()]),
            'recording' => __('The recording of your class is here: :name, :day', ['name' => $name, 'day' => $this->day()]),
            'yours' => __('You take your class yourself after all: :name, :day', ['name' => $name, 'day' => $this->day()]),
            'given' => __('You have a new subject or class: :name', ['name' => $name]),
            'observe' => __('You observe Practice Teaching at :name', ['name' => $name]),
            'holiday' => __('Holiday: :name, :day', ['name' => $name, 'day' => $this->day().($this->data['till'] === $this->data['day'] ? '' : ' – '.$this->day('till'))]),
            'workday' => __('Not a holiday any more, the classes will be held: :name, :day', ['name' => $name, 'day' => $this->day().($this->data['till'] === $this->data['day'] ? '' : ' – '.$this->day('till'))]),
            'more' => isset($this->data['day']) ? __('You have more time for :name: until :at', ['name' => $name, 'at' => $this->until()]) : __('You have more minutes for the quiz: :name', ['name' => $name]),
            'again' => __('You may take the quiz again: :name, until :at', ['name' => $name, 'at' => $this->until()]),
            'undone' => __('You have not handed in: :name', ['name' => $name]),
            'untaken' => __('You have not taken the quiz: :name', ['name' => $name]),
            'diary' => __('Please write the classes you have taught this week.'),
            'unmarked' => __('Papers are waiting for you to mark them.'),
            'slides' => __('The office asks for the slides of :name', ['name' => $name]),
            'unanswered' => __('Questions are waiting for your answer.'),
            'google' => __('Google has ended the connection. Please connect your Google account again.'),
            'connect' => __('Connect your Google account, so that your attendance in online classes is filled in.'),
            'rolled' => __('The attendance is filled in from Google Meet: :name, :day', ['name' => $name, 'day' => $this->day()]).(($n = $this->data['unknown'] ?? 0) ? '. '.trans_choice(':n person is not known|:n people are not known', $n, ['n' => Local::digits($n)]) : ''),
            'guests' => __('Nobody in the class on Google Meet is known yet. Please say who they are: :name, :day', ['name' => $name, 'day' => $this->day()]),
            'shut' => __('The recording of :name, :day is ready, but the trainees cannot open it. Please share the folder in Google Drive.', ['name' => $name, 'day' => $this->day()]),
            'doubt' => __(':name asks you to look at their attendance of :day', ['name' => $name, 'day' => $this->day()]),
            default => (string) $name,
        };
    }

    public function icon(): string
    {
        return ['task' => 'pen', 'quiz' => 'quiz', 'result' => 'mark', 'observed' => 'school', 'due' => 'clock', 'marks' => 'mark', 'back' => 'back', 'answer' => 'chat', 'question' => 'chat', 'off' => 'calendar', 'held' => 'calendar', 'moved' => 'clock', 'later' => 'clock', 'unmoved' => 'clock', 'found' => 'calendar', 'workday' => 'calendar', 'cover' => 'calendar', 'uncover' => 'calendar', 'covered' => 'calendar', 'yours' => 'calendar', 'holiday' => 'calendar', 'given' => 'book', 'observe' => 'school', 'undone' => 'pen', 'more' => 'clock', 'again' => 'quiz', 'untaken' => 'quiz', 'diary' => 'school', 'unmarked' => 'pen', 'unanswered' => 'chat', 'slides' => 'stack', 'recording' => 'film', 'google' => 'link', 'connect' => 'link', 'rolled' => 'done', 'guests' => 'people', 'doubt' => 'calendar', 'shut' => 'film'][$this->kind] ?? 'bell';
    }

    public function url(): string
    {
        [$page, $id] = $this->data['go'] + [null, null];

        // The teachers' repository is outside the LMS. A roll call has its class and its day.
        return $page === 'repo' ? route('teachers.subject', $id) : route("learn.$page", array_filter(array_slice($this->data['go'], 1)));
    }

    private function pick(string $key): ?string
    {
        [$bangla, $english] = ($this->data[$key] ?? []) + [null, null];

        return Local::bangla() ? ($bangla ?: $english) : ($english ?: $bangla);
    }

    /** An assignment ends with a day, a quiz at an hour of it. */
    private function until(): string
    {
        return $this->data['go'][0] === 'quiz' ? Quiz::at(now()->parse($this->data['day'])) : $this->day();
    }

    /** "Class moved: Psychology, Sunday, 4 Jan, 3:00 PM → 9:00 PM" */
    private function moved(?string $name): string
    {
        $new = ($this->data['to'] === $this->data['day'] ? '' : $this->day('to').', ').ClassTime::time($this->data['at']);

        return __('Class moved: :name, :old → :new', ['name' => $name, 'old' => $this->day().', '.ClassTime::time($this->data['was']), 'new' => $new]);
    }

    private function day(string $which = 'day'): string
    {
        $day = now()->parse($this->data[$which]);

        return Learn::day($day).', '.Local::shortDate($day);
    }
}
