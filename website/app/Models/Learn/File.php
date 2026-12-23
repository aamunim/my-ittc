<?php

namespace App\Models\Learn;

use App\Support\Local;
use App\Support\Media;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use RuntimeException;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

/** A file of the LMS. Its name on the disk is random, and only those who may see it get it. */
class File extends Model
{
    // The types that may come in: what they are served as, and how they begin.
    private const TYPES = [
        'pdf' => ['application/pdf', '/^%PDF-/'],
        'pptx' => ['application/vnd.openxmlformats-officedocument.presentationml.presentation', '/^PK\x03\x04/'],
        'docx' => ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', '/^PK\x03\x04/'],
        'xlsx' => ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', '/^PK\x03\x04/'],
        'ppt' => ['application/vnd.ms-powerpoint', '/^\xD0\xCF\x11\xE0/'],
        'doc' => ['application/msword', '/^\xD0\xCF\x11\xE0/'],
        'xls' => ['application/vnd.ms-excel', '/^\xD0\xCF\x11\xE0/'],
        'mp3' => ['audio/mpeg', '/^(ID3|\xFF[\xE0-\xFF])/'],
        'm4a' => ['audio/mp4', '/^....ftyp/s'],
        'ogg' => ['audio/ogg', '/^OggS/'],
        'wav' => ['audio/wav', '/^RIFF....WAVE/s'],
        'webm' => ['audio/webm', '/^\x1A\x45\xDF\xA3/'],
        'webp' => ['image/webp', '/^RIFF....WEBP/s'],
    ];

    public const PICTURES = ['jpg', 'jpeg', 'png', 'webp'];

    public const DOCUMENTS = ['pdf', 'pptx', 'ppt', 'docx', 'doc', 'xlsx', 'xls'];

    public const SOUNDS = ['mp3', 'm4a', 'ogg', 'wav', 'webm'];

    protected $table = 'learn_files';

    protected $guarded = [];

    protected $hidden = ['path'];

    /** Keeps an uploaded file, when it is of one of these types and what it says it is. */
    public static function keep(UploadedFile $file, array $types, string $field = 'file', int $mb = 24): self
    {
        $ext = strtolower($file->getClientOriginalExtension());
        $fail = fn (string $why) => throw ValidationException::withMessages([$field => mb_substr($file->getClientOriginalName(), 0, 80).': '.$why]);
        if (! $file->isValid() || $file->getSize() > $mb * 1048576) {
            $fail(__('it is too large, or did not arrive whole. At most :n MB.', ['n' => Local::digits($mb)]));
        }
        if (! in_array($ext, $types)) {
            $fail(__('this type of file is not taken.'));
        }
        if (in_array($ext, self::PICTURES)) {
            try {
                $data = Media::webp($file->getRealPath());
            } catch (RuntimeException) {
                $fail(__('the picture could not be read.'));
            }
            $ext = 'webp';
        } else {
            preg_match(self::TYPES[$ext][1], (string) file_get_contents($file->getRealPath(), length: 16)) || $fail(__('the file is damaged, or not what its name says.'));
            $data = fopen($file->getRealPath(), 'r');
        }
        $path = 'learn/'.Str::lower(Str::random(28)).".$ext";
        Storage::disk('local')->put($path, $data) || $fail(__('it could not be saved. Please try again.'));

        return self::create(['path' => $path, 'name' => mb_substr(pathinfo($file->getClientOriginalName(), PATHINFO_FILENAME), 0, 200), 'ext' => $ext, 'size' => Storage::disk('local')->size($path)]);
    }

    /**
     * Keeps several, or none of them when one is not taken (nor those kept with them before).
     *
     * @param  array<UploadedFile>  $uploads
     * @param  array<self>  $before
     * @return array<self>
     */
    public static function keepAll(array $uploads, array $types, string $field, array $before = [], int $mb = 24): array
    {
        $kept = [];
        try {
            foreach ($uploads as $upload) {
                $kept[] = self::keep($upload, $types, $field, $mb);
            }
        } catch (ValidationException $e) {
            foreach ([...$before, ...$kept] as $file) {
                $file->delete();
            }
            throw $e;
        }

        return $kept;
    }

    protected static function booted(): void
    {
        static::deleted(fn (self $file) => $file->drop());
    }

    /** Takes it from the disk. */
    public function drop(): void
    {
        Storage::disk('local')->delete($this->path);
    }

    /** The same file once more, to be deleted without the other. It takes no more room where the server can give one file two names. */
    public function twin(): self
    {
        $disk = Storage::disk('local');
        $path = 'learn/'.Str::lower(Str::random(28)).".$this->ext";
        $linked = fn () => function_exists('link') && @link($disk->path($this->path), $disk->path($path));
        // One that is missing from the disk stays missing in the copy.
        if ($disk->exists($this->path) && ! $linked() && ! $disk->copy($this->path, $path)) {
            throw new RuntimeException("$this->path could not be copied");
        }

        return self::create(['path' => $path] + $this->only('name', 'ext', 'size'));
    }

    public function isPicture(): bool
    {
        return $this->ext === 'webp';
    }

    public function isSound(): bool
    {
        return in_array($this->ext, self::SOUNDS);
    }

    public function send(bool $download = false): BinaryFileResponse
    {
        $path = Storage::disk('local')->path($this->path);
        abort_unless(is_file($path), 404);
        $headers = ['Content-Type' => self::TYPES[$this->ext][0]];
        $name = str_replace(['/', '\\', '%'], '-', $this->name).".$this->ext";

        return $download ? response()->download($path, $name, $headers) : response()->file($path, $headers);
    }
}
