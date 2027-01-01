<?php

namespace App\Models\Learn;

use App\Models\Bilingual;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;

class Teacher extends Model
{
    use Bilingual;

    protected $table = 'learn_teachers';

    protected $guarded = [];

    protected $hidden = ['password'];

    protected function casts(): array
    {
        return ['password' => 'hashed', 'must_change' => 'boolean', 'is_active' => 'boolean', 'with_attendance' => 'boolean', 'seen_at' => 'datetime'];
    }

    public function subjects(): BelongsToMany
    {
        return $this->belongsToMany(Subject::class, 'learn_subject_teacher');
    }

    public function isTeacher(): bool
    {
        return true;
    }

    public function called(): string
    {
        return $this->t('name');
    }

    /**
     * Changes with what a login was made with, so that it ends when that changes: their password, or the
     * staff sign-in ("staff") or staff attendance ("attendance") the office joined to them. Null: it is joined no more.
     */
    public function stamp(string $by = 'password'): ?string
    {
        $with = match ($by) {
            'staff' => $this->staff_email ? "staff|$this->staff_email" : null,
            'attendance' => $this->with_attendance ? "attendance|$this->phone" : null,
            default => $this->password,
        };

        return $with === null ? null : hash_hmac('sha256', $with, config('app.key'));
    }

    /** What the session keeps of a login. */
    public function login(string $by = 'password'): array
    {
        return ['role' => 'teacher', 'id' => $this->id, 'stamp' => $this->stamp($by)] + ($by === 'password' ? [] : ['by' => $by]);
    }

    /** The teacher the office joined to this email of staff. */
    public static function ofStaff(?string $email): ?self
    {
        return filled($email) ? static::where('staff_email', mb_strtolower(trim($email)))->where('is_active', true)->first() : null;
    }

    /**
     * The teacher of somebody signed in to staff attendance, as MY ITTC tells who that is, and how they were found.
     *
     * @return array{self, string}|null
     */
    public static function ofAttendance(array $who): ?array
    {
        if ($who['must_change'] ?? true) {
            return null;
        }
        $principal = ($who['kind'] ?? '') === 'principal';
        $one = static::ofStaff($who['web'] ?? null) ?? ($principal ? static::ofStaff($who['email'] ?? null) : null);
        if ($one) {
            return [$one, 'staff'];
        }
        $one = $principal || blank($who['email'] ?? null) ? null : static::where('phone', $who['email'])->where('with_attendance', true)->where('is_active', true)->first();

        return $one ? [$one, 'attendance'] : null;
    }
}
