<?php

namespace App\Models\Learn;

use App\Models\Bilingual;
use Illuminate\Database\Eloquent\Model;

class Teacher extends Model
{
    use Bilingual;

    protected $table = 'learn_teachers';

    protected $guarded = [];

    protected $hidden = ['password'];

    protected function casts(): array
    {
        return ['password' => 'hashed', 'must_change' => 'boolean', 'is_active' => 'boolean', 'seen_at' => 'datetime'];
    }

    public function isTeacher(): bool
    {
        return true;
    }

    public function called(): string
    {
        return $this->t('name');
    }

    /** Changes with the password, so a new one ends the logins made with the old. */
    public function stamp(): string
    {
        return hash_hmac('sha256', $this->password, config('app.key'));
    }
}
