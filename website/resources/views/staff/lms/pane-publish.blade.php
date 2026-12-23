{{-- What the trainees will see once the results are published. --}}
@php use App\Support\{Gradebook, Local}; $n = fn ($x) => Local::digits($x); $names = Gradebook::names(); $ready = $changed->count() + $new->count(); @endphp
<header><div><h2>{{ __('Publish the results?') }}</h2><small>{{ $subject->t('name') }}, {{ $batch->label() }}. {{ __('Trainees see them at once.') }}</small></div></header>
<form method="post" action="{{ route('staff.lms.grades.publish', [$subject, $batch]) }}" data-send="stay">@csrf
    <div class="in">
        <div class="split3"><span><b>{{ $n($new->count()) }}</b>{{ __('new') }}</span><span><b>{{ $n($changed->count()) }}</b>{{ __('changing') }}</span><span><b>{{ $n($gaps->count()) }}</b>{{ __('left out') }}</span></div>
        @unless ($ready)<p>{{ __('There is nothing new to publish now.') }}</p>@endunless
        @if ($changed->isNotEmpty())
            <h3>{{ __('Marks that change') }}</h3>
            <ul class="rows">@foreach ($changed as $row)@php $was = $row->grade->published; @endphp<li>@include('staff.lms.face', ['name' => $row->student->name, 'id' => $row->student->id])<span><b>{{ $row->student->name }}</b>@foreach ($row->parts as $part => $mark)@if (($was['parts'][$part] ?? null) != $mark)<small>{{ $names[$part] }}: {{ Gradebook::show($was['parts'][$part] ?? null) }} → {{ Gradebook::show($mark) }}</small>@endif @endforeach</span><span class="shift"><s>{{ Gradebook::show($was['total']) }}</s> → <b>{{ Gradebook::show($row->total) }}</b></span></li>@endforeach</ul>
            <label class="fld"><span>{{ __('Why the marks change') }}</span><input name="why" maxlength="300" required></label>
        @endif
        @if ($gaps->isNotEmpty())<details @if ($gaps->count() < 6) open @endif><summary>{{ __('Left out, a box is empty') }}</summary><p class="muted">{{ $gaps->map(fn ($r) => $r->student->name)->join(', ') }}</p></details>@endif
    </div>
    <footer>@if ($ready)<button class="btn">{{ __('Publish the results') }}</button>@endif<button type="button" class="btn line" data-shut>{{ __('Not now') }}</button></footer>
</form>
