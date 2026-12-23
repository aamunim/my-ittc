<?php

namespace App\Models\Learn;

use App\Support\Local;
use Illuminate\Database\Eloquent\Model;

/** What a trainee had in a quiz before taking it again. It counts for nothing, and is kept to be seen. */
class PastAttempt extends Model
{
    protected $table = 'learn_past_attempts';

    protected $guarded = [];

    protected function casts(): array
    {
        return ['sheet' => 'array', 'answers' => 'array', 'done_at' => 'immutable_datetime'];
    }

    public function outOf(): string
    {
        return Local::digits($this->score).' / '.Local::digits($this->out_of);
    }
}
