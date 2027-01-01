<?php

namespace App\Models\Learn;

use Illuminate\Database\Eloquent\Model;

/** Whose a Google account is, so that they are known in a class on Google Meet. The tokens of a teacher's never leave this server. */
class GoogleAccount extends Model
{
    protected $table = 'learn_google_accounts';

    protected $guarded = [];

    protected $hidden = ['access_token', 'refresh_token'];

    protected function casts(): array
    {
        return ['is_matched' => 'boolean', 'access_token' => 'encrypted', 'refresh_token' => 'encrypted', 'expires_at' => 'immutable_datetime'];
    }

    /** The one they connected themselves. */
    public static function of(Student|Teacher $who): ?self
    {
        return static::where($who->isTeacher() ? 'teacher_id' : 'student_id', $who->id)->where('is_matched', false)->first();
    }

    /** A teacher's of which Google lets nothing be done any more: it has to be connected again. */
    public function hasEnded(): bool
    {
        return $this->teacher_id !== null && $this->refresh_token === null;
    }
}
