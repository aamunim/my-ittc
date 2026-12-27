<?php

namespace App\Models\Learn;

use App\Support\Learn;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Student extends Model
{
    protected $table = 'learn_students';

    protected $guarded = [];

    protected function casts(): array
    {
        return ['is_active' => 'boolean', 'is_finished' => 'boolean', 'is_exempt' => 'boolean', 'overdue' => 'integer', 'overdue_since' => 'immutable_date', 'fees_at' => 'datetime', 'seen_at' => 'datetime'];
    }

    public function logins(): HasMany
    {
        return $this->hasMany(Login::class);
    }

    public function batch(): BelongsTo
    {
        return $this->belongsTo(Batch::class);
    }

    /** Where the Practice Teaching is done. */
    public function school(): BelongsTo
    {
        return $this->belongsTo(School::class);
    }

    public function taught(): HasMany
    {
        return $this->hasMany(Taught::class);
    }

    public function papers(): HasMany
    {
        return $this->hasMany(Paper::class);
    }

    /** The approved leaves, the latest first. */
    public function leaves(): HasMany
    {
        return $this->hasMany(Leave::class)->orderByDesc('from_day')->orderByDesc('id');
    }

    /** The calls and notes of the office, the latest first. */
    public function contacts(): HasMany
    {
        return $this->hasMany(Contact::class)->latest('id');
    }

    /** Those who are taught now: not who left, nor who completed the course. */
    public static function studying(): Builder
    {
        return static::where('is_active', true)->where('is_finished', false);
    }

    public function isTeacher(): bool
    {
        return false;
    }

    public function called(): string
    {
        return $this->name;
    }

    /** For how many days the oldest unpaid instalment has been late. */
    public function lateDays(): int
    {
        return $this->overdue_since ? max(0, (int) $this->overdue_since->diffInDays(CarbonImmutable::today())) : 0;
    }

    /** What the fee rule does to this trainee now: none, remind, limit or lock. */
    public function feeAct(): string
    {
        $rule = Learn::fee();
        $caught = ! $this->is_exempt && $this->overdue > 0 && $this->overdue >= $rule['min'] && $this->lateDays() >= $rule['days'];

        return $caught ? $rule['act'] : 'none';
    }

    /** Is this part of the LMS closed until the fee is paid? */
    public function shut(string $part): bool
    {
        return match ($this->feeAct()) {
            'lock' => true,
            'limit' => ! in_array($part, Learn::fee()['open']),
            default => false,
        };
    }

    /** How the LMS stands to this trainee: [word, colour]. */
    public function feeTag(): array
    {
        return $this->is_exempt ? [__('Exempted'), 'b'] : match ($this->feeAct()) {
            'limit' => [__('Partly closed'), 'y'],
            'lock' => [__('Fully closed'), 'r'],
            'remind' => [__('Reminding'), 'y'],
            default => [__('Fully open'), 'g'],
        };
    }

    /** What MY ITTC says about the fees: every instalment past its date, up to the whole balance. */
    public function setFees(iterable $installments, float|int|null $balance = null): void
    {
        $late = collect($installments)->filter(fn ($i) => ($i['status'] ?? '') === 'overdue' && (float) ($i['balance'] ?? 0) > 0);
        $sum = $late->sum(fn ($i) => (float) $i['balance']);
        $this->overdue = (int) ceil(max(0, $balance === null ? $sum : min($sum, $balance)));
        $this->overdue_since = $this->overdue ? $late->min('due_on') : null;
        $this->fees_at = now();
    }
}
