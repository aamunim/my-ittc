<?php

namespace App\Models\Learn;

use App\Support\Bin;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Str;

class Answer extends Model
{
    protected $table = 'learn_answers';

    protected $guarded = [];

    protected function casts(): array
    {
        return ['is_best' => 'boolean', 'is_office' => 'boolean'];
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
        if ($this->is_office) {
            return __('The office');
        }

        return $this->student ? $this->student->name : __(':name, teacher', ['name' => $this->teacher?->t('name') ?? __('Teacher')]);
    }

    public function toBin(): void
    {
        Bin::drop($this, 'answer', Str::limit($this->body ?: __('A voice'), 200), $this->question->subject->t('name'));
    }
}
