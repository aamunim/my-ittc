<?php

namespace App\Models\Learn;

use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** A trainee's sign-in with MY ITTC, with its tokens. They never leave this server. */
class Login extends Model
{
    protected $table = 'learn_logins';

    protected $guarded = [];

    protected $hidden = ['access_token', 'refresh_token'];

    protected function casts(): array
    {
        return ['is_app' => 'boolean', 'access_token' => 'encrypted', 'refresh_token' => 'encrypted', 'expires_at' => 'immutable_datetime', 'checked_at' => 'immutable_datetime'];
    }

    public function student(): BelongsTo
    {
        return $this->belongsTo(Student::class);
    }

    /** What is kept of a session the app's API gave. */
    public static function tokens(array $session): array
    {
        return ['access_token' => $session['access_token'], 'refresh_token' => $session['refresh_token'], 'expires_at' => CarbonImmutable::createFromTimestamp($session['expires_at'])];
    }
}
