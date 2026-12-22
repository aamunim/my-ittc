<?php

namespace App\Models\Learn;

use App\Support\Learn;
use App\Support\Local;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;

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

    public static function of(Student|Teacher $who): Builder
    {
        return static::where($who->isTeacher() ? 'teacher_id' : 'student_id', $who->id);
    }

    /** Work that ends tomorrow and is not handed in: said once, when the trainee or their app comes by. */
    public static function remind(Student $me): void
    {
        foreach (Task::waiting($me)->whereDate('due_on', today()->addDay())->get() as $task) {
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
            default => (string) $name,
        };
    }

    public function icon(): string
    {
        return ['task' => 'pen', 'quiz' => 'quiz', 'result' => 'mark', 'observed' => 'school', 'due' => 'clock', 'marks' => 'mark', 'back' => 'back', 'answer' => 'chat', 'question' => 'chat', 'off' => 'calendar'][$this->kind] ?? 'bell';
    }

    public function url(): string
    {
        [$page, $id] = $this->data['go'] + [null, null];

        return route("learn.$page", array_filter([$id]));
    }

    private function pick(string $key): ?string
    {
        [$bangla, $english] = $this->data[$key] + [null, null];

        return Local::bangla() ? ($bangla ?: $english) : ($english ?: $bangla);
    }

    private function day(): string
    {
        $day = now()->parse($this->data['day']);

        return Learn::day($day).', '.Local::shortDate($day);
    }
}
