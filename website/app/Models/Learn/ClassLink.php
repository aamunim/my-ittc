<?php

namespace App\Models\Learn;

use Illuminate\Database\Eloquent\Model;

/** The link of a weekly class on one day only, in place of its own. */
class ClassLink extends Model
{
    protected $table = 'learn_class_links';

    protected $guarded = [];

    protected function casts(): array
    {
        return ['day' => 'immutable_date'];
    }
}
