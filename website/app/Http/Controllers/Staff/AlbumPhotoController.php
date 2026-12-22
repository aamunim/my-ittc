<?php

namespace App\Http\Controllers\Staff;

use App\Http\Controllers\Controller;
use App\Models\Activity;
use App\Models\Album;
use App\Models\Photo;
use App\Support\Library;
use App\Support\Media;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;
use RuntimeException;

class AlbumPhotoController extends Controller
{
    /** A picture or PDF put into a page's text. */
    public function upload(Request $request): JsonResponse
    {
        $file = $request->validate(['file' => 'required|file|max:20480'])['file'];
        $pdf = $file->getMimeType() === 'application/pdf';
        $path = $this->tryTo(fn () => Library::add($file, $pdf, 1600));

        return response()->json(['url' => Media::url($path)]);
    }

    /** One picture at a time, sent or chosen from the library: the page sends them one after another. */
    public function store(Request $request, Album $album): JsonResponse
    {
        $path = Library::picked($request, 'file', 'image');
        if (! $path) {
            $file = $request->validate(['file' => 'required|file|max:20480'])['file'];
            $path = $this->tryTo(fn () => Library::add($file));
        }
        $album->photos()->create(['path' => $path]);
        if ($request->boolean('last')) {
            Activity::log('added a photo', $album->t('title'));
        }

        return response()->json(['ok' => true]);
    }

    public function update(Request $request, Photo $photo): RedirectResponse
    {
        $photo->update($request->validate(['caption' => 'nullable|string|max:200', 'caption_en' => 'nullable|string|max:200']) + ['is_pinned' => $request->boolean('is_pinned')]);

        return back()->with('ok', __('The photo is saved.'));
    }

    /** The same picture, cropped or turned. */
    public function replace(Request $request, Photo $photo): JsonResponse
    {
        $file = $request->validate(['file' => 'required|file|max:20480'])['file'];
        $old = $photo->path;
        $photo->update(['path' => $this->tryTo(fn () => Library::add($file))]);
        Media::delete($old);
        Activity::log('cropped or rotated a photo', (string) $photo->album?->t('title'));

        return response()->json(['ok' => true]);
    }

    public function destroy(Photo $photo): RedirectResponse
    {
        $photo->delete();
        Activity::log('moved a photo to trash', (string) $photo->album?->t('title'));

        return back()->with('ok', __('The photo is in the trash.'))->with('undo', ["photo-$photo->id"]);
    }

    private function tryTo(callable $save): string
    {
        try {
            return $save();
        } catch (RuntimeException $e) {
            throw ValidationException::withMessages(['file' => $e->getMessage()]);
        }
    }
}
