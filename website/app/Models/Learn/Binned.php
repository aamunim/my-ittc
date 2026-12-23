<?php

namespace App\Models\Learn;

use Illuminate\Database\Eloquent\Model;

/** Something deleted in the LMS that can still be brought back (App\Support\Bin). */
class Binned extends Model
{
    public const UPDATED_AT = null;

    protected $table = 'learn_bin';

    protected $guarded = [];

    protected function casts(): array
    {
        return ['rows' => 'array', 'freed' => 'array', 'files' => 'array', 'created_at' => 'immutable_datetime'];
    }
}
