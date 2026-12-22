<?php

namespace App\Models\Learn;

use Illuminate\Database\Eloquent\Model;

/** What a trainee has done with a lesson, and their own note on it. */
class Progress extends Model
{
    protected $table = 'learn_progress';

    protected $guarded = [];

    protected function casts(): array
    {
        return ['opened_at' => 'datetime', 'done_at' => 'datetime'];
    }
}
