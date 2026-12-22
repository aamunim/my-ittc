<?php

namespace App\Http\Controllers\Staff;

use App\Http\Controllers\Controller;
use App\Models\Draft;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

/** The forms save themselves here while staff write. */
class DraftController extends Controller
{
    public function store(Request $request, string $subject): Response
    {
        abort_unless((bool) Draft::place($subject), 404);
        $data = array_filter($request->except('_token', '_method'), fn ($value) => $value === null || is_string($value));
        abort_if(count($data) > 200 || strlen(implode($data)) > 3_000_000, 413);
        // Touched even when nothing changed, to be newer than what it was written over.
        Draft::updateOrCreate(['staff_id' => session('staff.id'), 'subject' => $subject], ['data' => $data, 'updated_at' => now()]);

        return response()->noContent();
    }

    public function destroy(string $subject): RedirectResponse
    {
        Draft::drop($subject);

        return redirect(Draft::place($subject)[1] ?? route('staff.dashboard'))->with('ok', __('The draft is discarded.'));
    }
}
