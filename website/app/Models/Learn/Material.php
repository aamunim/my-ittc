<?php

namespace App\Models\Learn;

use App\Models\Bilingual;
use App\Support\Local;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** A course material: a file, a written note or a link, of a whole subject or of one lesson. */
class Material extends Model
{
    use Bilingual;

    // [on its badge, colour, name]
    public const KINDS = [
        'pdf' => ['PDF', 'p', 'PDF'], 'slides' => ['PPT', 's', 'Slides'], 'note' => ['NOTE', 'nt', 'Notes'], 'word' => ['DOC', 'w', 'Word and forms'],
        'audio' => ['MP3', 'a', 'Audio'], 'picture' => ['PIC', 'pc', 'Pictures'], 'link' => ['LINK', 'l', 'Links'],
    ];

    protected $table = 'learn_materials';

    protected $guarded = [];

    protected function casts(): array
    {
        return ['is_downloadable' => 'boolean', 'is_published' => 'boolean'];
    }

    public function subject(): BelongsTo
    {
        return $this->belongsTo(Subject::class);
    }

    public function lesson(): BelongsTo
    {
        return $this->belongsTo(Lesson::class);
    }

    public function file(): BelongsTo
    {
        return $this->belongsTo(File::class);
    }

    public function source(): BelongsTo
    {
        return $this->belongsTo(File::class, 'original_id');
    }

    public function readers(): HasMany
    {
        return $this->hasMany(MaterialReader::class);
    }

    /** What this one may see: published, of their subjects, and of no lesson that is still closed. */
    public static function of(Student|Teacher $who): Builder
    {
        return static::with('subject', 'file', 'source')->whereIn('subject_id', Subject::reaching($who)->select('id'))
            ->when(! $who->isTeacher(), fn ($q) => $q->where('is_published', true)->where(fn ($q) => $q->whereNull('lesson_id')->orWhereHas('lesson', fn ($q) => $q->open())));
    }

    /** The kind that goes with a type of file. */
    public static function kindOf(string $ext): string
    {
        return match (true) {
            in_array($ext, ['ppt', 'pptx']) => 'slides',
            in_array($ext, ['doc', 'docx', 'xls', 'xlsx']) => 'word',
            in_array($ext, File::SOUNDS) => 'audio',
            in_array($ext, File::PICTURES) => 'picture',
            default => 'pdf',
        };
    }

    /** "2 MB", "Written here" or the site a link leads to. */
    public function about(): string
    {
        return match ($this->kind) {
            'note' => __('To read here'),
            'link' => (string) parse_url((string) $this->link, PHP_URL_HOST),
            default => ($file = $this->source ?? $this->file) ? Local::size($file->size) : '',
        };
    }
}
