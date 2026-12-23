<?php

namespace App\Models\Learn;

use App\Models\Bilingual;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** A question many ask, with its answer, for all who learn or teach the subject; without a subject for everyone. */
class Faq extends Model
{
    use Bilingual;

    protected $table = 'learn_faqs';

    protected $guarded = [];

    protected function casts(): array
    {
        return ['is_published' => 'boolean'];
    }

    public function subject(): BelongsTo
    {
        return $this->belongsTo(Subject::class);
    }

    /** Those this one sees: about everything first, then by subject, each in the order given. */
    public static function of(Student|Teacher $who): Builder
    {
        return static::where('is_published', true)->where(fn ($q) => $q->whereNull('subject_id')->orWhereIn('subject_id', Subject::of($who)->select('learn_subjects.id')->reorder()))
            ->with('subject')->orderByRaw('subject_id is not null')->orderBy(Subject::select('position')->whereColumn('learn_subjects.id', 'learn_faqs.subject_id'))->orderBy('subject_id')->orderBy('position')->orderBy('id');
    }
}
