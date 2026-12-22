<?php

namespace App\Models\Learn;

use Illuminate\Database\Eloquent\Model;

/** A day on which a class of the routine is not held. */
class ClassOff extends Model
{
    protected $table = 'learn_class_offs';

    protected $guarded = [];

    protected function casts(): array
    {
        return ['day' => 'immutable_date'];
    }
}
