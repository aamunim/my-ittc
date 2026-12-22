<?php

namespace App\Models;

use App\Support\Panel;
use App\Support\Site;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;

/** What a staff member wrote in a form and has not saved yet. Each sees only their own. */
class Draft extends Model
{
    protected $guarded = [];

    protected function casts(): array
    {
        return ['data' => 'array'];
    }

    public function scopeMine(Builder $query): void
    {
        $query->where('staff_id', session('staff.id'));
    }

    /** Fills the form about to be shown with its draft, unless it comes back with a mistake to put right. */
    public static function open(string $subject): ?self
    {
        $draft = session()->hasOldInput() ? null : static::mine()->where('subject', $subject)->first();
        if ($draft) {
            session()->now('_old_input', $draft->data);
        }

        return $draft;
    }

    public static function drop(string $subject): void
    {
        static::mine()->where('subject', $subject)->delete();
    }

    /** Have the texts been changed since? */
    public function isBehind(): bool
    {
        return Version::where('subject', $this->subject)->where('created_at', '>', $this->updated_at)->exists();
    }

    /** The form it belongs to: [name, address]; null when there is none. */
    public static function place(string $subject): ?array
    {
        if ($subject === 'settings') {
            return [__('Site settings'), route('staff.settings')];
        }
        [$kind, $id] = explode('-', $subject, 2) + [1 => ''];
        if ($kind === 'section' && config("site.home.$id")) {
            return [__('Home page: :the', ['the' => app(Site::class)->sections()[$id]['title'] ?? __('The large part at the top')]), route('staff.section', $id)];
        }
        if (! in_array($kind, Panel::kinds(), true)) {
            return null;
        }
        $spec = Panel::spec($kind);
        if ($id === 'new') {
            return [__('New: :one', ['one' => $spec['one']]), route('staff.records.create', $kind)];
        }
        $record = ctype_digit($id) ? Panel::query($kind)->find($id) : null;

        return $record ? [$spec['one'].': '.$record->t($spec['title']), route('staff.records.edit', [$kind, $record->id])] : null;
    }
}
