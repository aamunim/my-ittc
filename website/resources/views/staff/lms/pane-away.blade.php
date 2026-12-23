{{-- A day a teacher cannot come: what becomes of each class. --}}
@php use App\Models\Learn\ClassTime; use App\Support\{Learn, Local}; use Carbon\CarbonImmutable; @endphp
<header>@include('staff.lms.face', ['name' => $t->t('name'), 'id' => $t->id])<div><h2>{{ __(':name is away', ['name' => $t->t('name')]) }}</h2><small>{{ Learn::day($day) }}, {{ Local::date($day) }}</small></div></header>
<div class="in apart">
    @if ($days->isEmpty())<p>{{ __('This teacher has no class in the next three weeks.') }}</p>@else
        <nav class="chips" aria-label="{{ __('Day') }}">@foreach ($days as $d)@php $d = CarbonImmutable::parse($d); @endphp<a href="{{ route('staff.lms.teacher.away', [$t, 'day' => $d->toDateString()]) }}" data-pane @if ($d->isSameDay($day)) aria-current="true" @endif>{{ Learn::day($d) }} <small>{{ Local::shortDate($d) }}</small></a>@endforeach</nav>@endif
</div>
@if ($classes->isNotEmpty())<form method="post" action="{{ route('staff.lms.teacher.away', $t) }}" data-send>@csrf<input type="hidden" name="day" value="{{ $day->toDateString() }}">
    <div class="in">
        @foreach ($classes as $c)<label class="fld"><span>{{ $c->subject->t('name') }}</span><small>{{ collect([ClassTime::time($c->starts_at).' – '.ClassTime::time($c->ends_at), $c->batch?->label(), $c->place(), $c->cover ? __(':name takes it now', ['name' => $c->takenBy()]) : null])->filter()->join(', ') }}</small>
            <select name="do[{{ $c->id }}]"><option value="">{{ __('No change') }}</option><option value="off">{{ __('Cancel the class') }}</option>@if ($c->cover)<option value="own">{{ __('Its own teacher takes it') }}</option>@endif
                @include('staff.lms.stand-ins', ['subject' => $c->subject, 'busy' => $c->busy, 'picked' => $c->cover?->teacher_id])</select></label>@endforeach
        <label class="fld"><span>{{ __('Reason, for the cancelled ones (optional)') }}</span><input name="why" maxlength="200"></label>
        <p class="muted">{{ __('Everyone it concerns is told at once.') }}</p>
    </div>
    <footer><button class="btn">{{ __('Save') }}</button></footer>
</form>@endif
