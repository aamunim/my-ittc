<?php

namespace App\Models\Learn;

use Illuminate\Database\Eloquent\Model;

/** What one trainee did with one material: opened it, or saved it among their own. */
class MaterialReader extends Model
{
    public $timestamps = false;

    protected $table = 'learn_material_student';

    protected $guarded = [];

    protected function casts(): array
    {
        return ['is_opened' => 'boolean', 'is_starred' => 'boolean'];
    }
}
