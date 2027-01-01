<?php

namespace App\Models\Learn;

use App\Support\AppApi;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\Request;

/** The app on the phone of a trainee or teacher, as Firebase knows it: woken when they should hear of something at once. */
class Phone extends Model
{
    private const MANY = 400; // to one call

    protected $table = 'learn_phones';

    protected $guarded = [];

    /** The app says with its own calls whose phone it is. */
    public static function keep(Request $request, Student|Teacher $who): void
    {
        $token = (string) $request->header('X-Phone');
        if (! preg_match('/^[A-Za-z0-9_:.\/+=-]{60,1000}$/', $token)) {
            return;
        }
        $of = ['student_id' => $who->isTeacher() ? null : $who->id, 'teacher_id' => $who->isTeacher() ? $who->id : null];
        static::updateOrCreate(['hash' => hash('sha256', $token)], ['token' => $token] + $of);
    }

    /**
     * Wakes their phones once this answer has gone out; the app then asks for the news itself. Never fails.
     *
     * @param  iterable<int>  $students
     * @param  iterable<int>  $teachers
     */
    public static function wake(iterable $students, iterable $teachers = []): void
    {
        $phones = static::where(fn ($q) => $q->whereIn('student_id', collect($students))->orWhereIn('teacher_id', collect($teachers)))->pluck('token', 'hash');
        if ($phones->isEmpty()) {
            return;
        }
        defer(fn () => rescue(function () use ($phones) {
            foreach ($phones->chunk(self::MANY) as $some) {
                $gone = app(AppApi::class)->wake($some->values()->all());
                static::whereIn('hash', $some->filter(fn ($token) => in_array($token, $gone, true))->keys())->delete();
            }
        }));
    }
}
