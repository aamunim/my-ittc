<?php

namespace App\Models\Repo;

use App\Models\Learn\File;
use App\Models\Learn\Material;
use App\Models\Learn\Teacher;
use App\Support\Local;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** Something a teacher uses in a class: a file with its earlier versions, or a link. */
class Item extends Model
{
    public const KINDS = ['slides' => 'Slides', 'note' => 'Lecture note', 'plan' => 'Lesson plan', 'handout' => 'Handout', 'other' => 'Other file', 'link' => 'Video or other link'];

    protected $table = 'repo_items';

    protected $guarded = [];

    protected function casts(): array
    {
        return ['teacher_id' => 'integer', 'version_id' => 'integer'];
    }

    protected static function booted(): void
    {
        static::deleting(fn (self $item) => $item->versions()->with('file')->get()->each->delete());
    }

    /** What may be kept here. */
    public static function types(): array
    {
        return [...File::DOCUMENTS, ...File::PICTURES, ...array_diff(File::SOUNDS, ['webm'])];
    }

    public function lecture(): BelongsTo
    {
        return $this->belongsTo(Lecture::class);
    }

    public function versions(): HasMany
    {
        return $this->hasMany(Version::class)->orderBy('id');
    }

    /** The version in use. */
    public function version(): BelongsTo
    {
        return $this->belongsTo(Version::class);
    }

    /** The kind most files of this type are. Slides are often kept as a PDF, and then their name says so. */
    public static function kindOf(File $file): string
    {
        $ext = $file->ext;

        return match (preg_match('/slide|স্লাইড/iu', $file->name) && $ext === 'pdf' ? 'slides' : Material::kindOf($ext)) {
            'slides' => 'slides',
            'word' => in_array($ext, ['doc', 'docx']) ? 'note' : 'other',
            'pdf' => 'handout',
            default => 'other',
        };
    }

    /** Puts a new file in use; those before it stay. */
    public function renew(File $file, string $who, ?int $teacher = null): void
    {
        $this->update(['version_id' => $this->versions()->create(['file_id' => $file->id, 'who' => mb_substr($who, 0, 150), 'teacher_id' => $teacher])->id]);
    }

    /** Given by this teacher, and no one else has put a file in it: only then may they delete it. */
    public function isOf(Teacher $teacher): bool
    {
        return $this->teacher_id === $teacher->id && $this->versions->every(fn ($v) => $v->teacher_id === $teacher->id);
    }

    /** "Slides, 2.4 MB, version 2" */
    public function about(): string
    {
        $file = $this->version?->file;

        return collect([
            __(self::KINDS[$this->kind]), $file ? strtoupper($file->ext).' '.Local::size($file->size) : parse_url((string) $this->link, PHP_URL_HOST),
            $this->versions->count() > 1 ? __('version :n', ['n' => Local::digits($this->versions->search(fn ($v) => $v->id === (int) $this->version_id) + 1)]) : null,
        ])->filter()->join(', ');
    }
}
