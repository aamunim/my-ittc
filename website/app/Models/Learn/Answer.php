<?php

namespace App\Models\Learn;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Answer extends Model
{
    protected $table = 'learn_answers';

    protected $guarded = [];

    protected function casts(): array
    {
        return ['is_best' => 'boolean'];
    }

    public function question(): BelongsTo
    {
        return $this->belongsTo(Question::class);
    }

    public function student(): BelongsTo
    {
        return $this->belongsTo(Student::class);
    }

    public function teacher(): BelongsTo
    {
        return $this->belongsTo(Teacher::class);
    }

    public function voice(): BelongsTo
    {
        return $this->belongsTo(File::class, 'voice_id');
    }

    public function by(): string
    {
        return $this->student ? $this->student->name : __(':name, teacher', ['name' => $this->teacher?->t('name') ?? __('Teacher')]);
    }

    public function erase(): void
    {
        $voice = $this->voice;
        $this->delete();
        $voice?->delete();
    }
}
