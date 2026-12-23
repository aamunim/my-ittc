{{-- More time for some, for an assignment or a quiz ($of): what was given, and a form for more. $people: those who can get it. --}}
@php use App\Models\Learn\Task; use App\Support\Local; $task = $of instanceof Task; $close = $task ? $of->due_on : $of->closes_at; @endphp
@if ($of->extensions->isNotEmpty())<ul class="people">@foreach ($of->extensions as $e)
    <li><span><b>{{ $e->student ? $e->student->name.', '.__('Roll :code', ['code' => Local::digits($e->student->code)]) : $e->batch?->label() }}</b><small>{{ $e->gives() }}</small><small>{{ collect([$e->why, $e->who])->filter()->join(', ') }}</small></span><form method="post" action="{{ route('staff.lms.more.delete', $e) }}" data-ask="{{ __('Take back the time given? They are not told.') }}">@csrf @method('DELETE')<button class="ib" aria-label="{{ __('Take back') }}"><x-icon name="bin"/></button></form></li>
@endforeach</ul>@endif
<form class="care" method="post" action="{{ $to }}" data-send="stay">@csrf
    <div class="in">
        <label class="fld"><span>{{ __('For whom') }}</span><select name="for" required><option value="">{{ __('Choose') }}</option>
            <optgroup label="{{ __('A whole batch') }}">@foreach ($people->pluck('batch')->filter()->unique('id') as $b)<option value="b{{ $b->id }}">{{ $b->label() }}</option>@endforeach</optgroup>
            @foreach ($people->groupBy(fn ($x) => $x->batch?->label() ?? __('No batch')) as $label => $group)<optgroup label="{{ $label }}">@foreach ($group as $x)<option value="s{{ $x->id }}">{{ Local::digits($x->code) }}, {{ $x->name }}</option>@endforeach</optgroup>@endforeach</select></label>
        @if ($task)<label class="fld"><span>{{ __('New last day') }}</span><input type="date" name="until" min="{{ $close->addDay()->toDateString() }}" required></label>
        @else<div class="two-of"><label class="fld"><span>{{ __('Open until') }}</span><input type="datetime-local" name="until"><small>{{ __('Empty: as for all.') }}</small></label>@if ($of->minutes)<label class="fld"><span>{{ __('Minutes more') }}</span><input type="number" name="minutes" min="1" max="300"><small>{{ __('All have :n.', ['n' => Local::digits($of->minutes)]) }}</small></label>@endif</div>@endif
        <label class="fld"><span>{{ __('Reason, if you like') }}</span><input name="why" maxlength="300"></label>
        <button class="btn">{{ __('Give more time') }}</button>
        <p class="muted">{{ $task ? __('Papers handed in by then are not late: what was cut from their marks comes back.') : __('For those who have not begun it. If the right answers are shown when the quiz closes, all wait for them until the last one\'s time is over.') }} @if (! $task && $close->isPast()) {{ __('The quiz has closed for the others, so they may have seen the right answers already.') }}@endif {{ __('They get a notice. Only staff see the reason.') }}</p>
    </div>
</form>
