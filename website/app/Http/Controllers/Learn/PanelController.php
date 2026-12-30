<?php

namespace App\Http\Controllers\Learn;

use App\Http\Controllers\Controller;
use App\Models\Learn\Batch;
use App\Models\Learn\RollCall;
use App\Models\Learn\Subject;
use App\Support\StaffAuth;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\RequestException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** What MY ITTC's panel asks of the LMS, with the staff member's own sign-in to the panel. */
class PanelController extends Controller
{
    /** A batch's subjects, and the percent of its classes each trainee was in: {MY ITTC id: percent}, without those no roll call names. */
    public function batch(Request $request, StaffAuth $auth): JsonResponse
    {
        $token = (string) $request->bearerToken();
        abort_unless($token !== '' && strlen($token) < 5000, 401);
        $asked = $request->validate(['course' => 'required|string|max:200', 'batch' => 'required|string|max:200', 'from' => 'nullable|date_format:Y-m-d']);
        abort_unless(StaffAuth::ready(), 503);
        try {
            abort_unless($auth->isStaff($token), 401);
        } catch (ConnectionException|RequestException $e) {
            report($e);
            abort(503);
        }
        $batch = Batch::firstWhere(['course' => mb_substr(trim($asked['course']), 0, 150), 'name' => mb_substr(trim($asked['batch']), 0, 150)]);
        if (! $batch) {
            return response()->json(['known' => false, 'subjects' => [], 'attendance' => (object) []]);
        }
        $ids = $batch->students()->pluck('ittc_id', 'id');
        $from = $asked['from'] ?? null;
        $sums = RollCall::sums('student_id', fn ($q) => $q->whereIn('x.student_id', $ids->keys())->when($from, fn ($q) => $q->where('learn_roll_calls.day', '>=', $from)));

        return response()->json([
            'known' => true,
            'subjects' => Subject::whereHas('batches', fn ($q) => $q->whereKey($batch->id))->orderBy('position')->orderBy('id')->get()->map(fn ($s) => ['bn' => $s->name, 'en' => $s->name_en ?: $s->name]),
            'attendance' => (object) $sums->mapWithKeys(fn ($x, $id) => [$ids[$id] => $x->percent])->all(),
        ]);
    }
}
