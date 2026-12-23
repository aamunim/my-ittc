{{-- A teacher beside the page. --}}
@php use App\Support\{Local, Roster}; @endphp
<header>@include('staff.lms.face', ['name' => $t->t('name'), 'id' => $t->id])<div><h2>{{ $t->t('name') }}</h2><small>{{ $t->seen_at ? __('Last here: :when', ['when' => Roster::ago($t->seen_at)]) : __('Never here yet') }}</small></div></header>
<div class="in">
    <h3>{{ __('The last 7 days') }}</h3>
    @if ($held)<div class="hb"><span>{{ __('Rolls called') }}</span><span class="meter"><i @class(['late' => $called < $held]) style="width:{{ round(100 * $called / $held) }}%"></i></span><b>{{ __(':n of :all', ['n' => Local::digits($called), 'all' => Local::digits($held)]) }}</b></div>@else<p class="muted">{{ __('No classes in these days.') }}</p>@endif
    <h3>{{ __('Waiting') }}</h3>
    <dl><dt>{{ __('Papers to mark') }}</dt><dd>{{ Local::digits($t->papers) }}</dd>@if ($t->papers)<dt>{{ __('Oldest') }}</dt><dd>{{ trans_choice(':old day|:old days', $t->oldest, ['old' => Local::digits($t->oldest)]) }}</dd>@endif<dt>{{ __('Questions to answer') }}</dt><dd>{{ Local::digits($t->questions) }}</dd></dl>
    @if ($covers->isNotEmpty())<h3>{{ __('Classes changed hands') }}</h3><ul class="rows">@foreach ($covers as $date => $classes)@foreach ($classes as $c)<li><span><b>{{ $c->subject->t('name') }}</b><small>{{ Local::shortDate(Carbon\CarbonImmutable::parse($date)) }}, {{ App\Models\Learn\ClassTime::time($c->starts_at) }}</small></span><span class="shift"><small>{{ $c->isBy($t) ? $c->insteadOf() : __(':name takes it', ['name' => $c->takenBy()]) }}</small></span></li>@endforeach @endforeach</ul>@endif
    <h3>{{ __('Duties') }}</h3>
    <div class="row"><a class="btn line small" href="{{ route('staff.lms.teacher.away', $t) }}" data-pane><x-icon name="calendar"/>{{ __('Away on a day') }}</a><a class="btn line small" href="{{ route('staff.lms.teacher.hand', $t) }}" data-pane><x-icon name="people"/>{{ __('Hand over') }}</a><a class="btn line small" href="{{ route('staff.lms.routine', ['of' => "t$t->id"]) }}"><x-icon name="page"/>{{ __('Routine') }}</a></div>
    <h3>{{ __('Details') }}</h3>
    <form method="post" action="{{ route('staff.lms.teachers.save', $t) }}" data-auto>@csrf @method('PUT')
        @include('staff.lms.teacher-form')
        <label class="onoff"><span class="switch"><input type="checkbox" name="is_active" value="1" @checked($t->is_active)></span><b>{{ __('Can enter the LMS') }}</b></label>
    </form>
    <p class="saved" data-said role="status"></p>
</div>
<footer><form method="post" action="{{ route('staff.lms.teachers.password', $t) }}" data-ask="{{ __(':name: give a new password? The present one stops working.', ['name' => $t->name]) }}">@csrf<button class="btn line"><x-icon name="lock"/>{{ __('Give a new password') }}</button></form></footer>
