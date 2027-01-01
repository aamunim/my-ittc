{{-- A class of the routine, new or to be changed; $day is the one it was pressed on. --}}
@php use App\Support\{Calendar, Learn, Local}; $c = $class; $on = $day ? \Carbon\CarbonImmutable::parse($day) : null; $every = old('every', $c->on_day ? 'once' : 'week'); $off = $day ? $c->offs->first(fn ($o) => $o->day->toDateString() === $day) : null; @endphp
<header>@if ($c->exists)@include('staff.lms.face', ['colourOf' => $c->subject])@endif<div><h2>{{ $c->exists ? $c->subject->t('name') : __('New class') }}</h2>@if ($on)<small>{{ Learn::day($on) }}, {{ Local::date($on) }}</small>@endif</div></header>
@if ($that?->move)<form class="in apart" method="post" action="{{ route('staff.lms.moves.back', $that->move) }}" data-send="stay">@csrf @method('DELETE')<p>{{ $that->isGone() ? $that->move->words() : $that->move->from($that) }}. {{ __('Moved by :name, :at', ['name' => $that->move->who, 'at' => App\Models\Learn\Post::at($that->move->updated_at)]) }}{{ $that->move->why ? '. '.$that->move->why : '' }}</p><button class="btn line">{{ __('Put it back') }}</button></form>@endif
@if ($that?->isGone())@elseif ($that?->holiday)<div class="in apart"><p>{{ __('It is a holiday: :name', ['name' => $that->holiday->t('name')]) }}</p><p><a class="btn line small" href="{{ route('staff.lms.holiday', ['day' => $day]) }}" data-pane>{{ __('Holidays') }}</a></p></div>
@elseif ($on)
    @unless ($off)<form class="in apart" method="post" action="{{ route('staff.lms.class.cover', $c) }}" data-send="stay">@csrf<input type="hidden" name="day" value="{{ $day }}">
        <label class="fld"><span>{{ __('Who takes it on this day') }}</span><select name="teacher_id"><option value="">{{ ($own = $that->ownTeachers()->map->t('name')->join(', ')) !== '' ? __('As in the routine: :name', ['name' => $own]) : __('As in the routine') }}</option>@include('staff.lms.stand-ins', ['subject' => $c->subject, 'others' => $teachers, 'picked' => $that->cover?->teacher_id])</select></label>
        <button class="btn line">{{ __('Change for this day only') }}</button>
    </form>@endunless
    <form class="in apart" method="post" action="{{ route('staff.lms.class.off', $c) }}" data-send="stay">@csrf<input type="hidden" name="day" value="{{ $day }}">
        @if ($off)<p>{{ __('Cancelled on this day:why.', ['why' => $off->why ? ': '.$off->why : '']) }}</p><button class="btn line" name="back" value="1">{{ __('Hold it after all') }}</button>
        @else<label class="fld"><span>{{ __('Why it is cancelled (optional)') }}</span><input name="why" maxlength="200"></label><button class="btn line">{{ __('Cancel the class of this day only') }}</button>@endif
    </form>
@endif
@if ($c->exists)<form id="drop" method="post" action="{{ route('staff.lms.class.delete', $c) }}" data-ask="{{ __('Delete the class from the routine for good?') }}">@csrf @method('DELETE')</form>@endif
<form method="post" action="{{ route('staff.lms.class', array_filter([$c->id])) }}" data-send{{ $c->exists ? '=stay' : '' }}>@csrf
    <div class="in">
        <label class="fld"><span>{{ __('Subject') }}</span><select name="subject_id" required><option value="">{{ __('Choose') }}</option>@foreach ($subjects as $s)<option value="{{ $s->id }}" @selected((int) old('subject_id', $c->subject_id) === $s->id)>{{ $s->t('name') }}</option>@endforeach</select></label>
        <label class="fld"><span>{{ __('Batch') }}</span><select name="batch_id"><option value="">{{ __('All batches of the subject') }}</option>@foreach ($batches as $b)<option value="{{ $b->id }}" @selected((int) old('batch_id', $c->batch_id) === $b->id)>{{ $b->label() }}</option>@endforeach</select></label>
        <label class="fld"><span>{{ __('Who takes it') }}</span><select name="teacher_id"><option value="">{{ __('The subject\'s teacher') }}</option>@foreach ($teachers as $t)<option value="{{ $t->id }}" @selected((int) old('teacher_id', $c->teacher_id) === $t->id)>{{ $t->t('name') }}</option>@endforeach</select></label>
        <div class="two-of"><label class="fld"><span>{{ __('When') }}</span><select name="every" data-kind><option value="week" @selected($every === 'week')>{{ __('Every week') }}</option><option value="once" @selected($every === 'once')>{{ __('One day only (an extra class)') }}</option></select></label>
            <label class="fld" data-for="week"><span>{{ __('Weekday') }}</span><select name="weekday">@foreach (App\Models\Learn\ClassTime::WEEK as $d)<option value="{{ $d }}" @selected((int) old('weekday', $c->weekday) === $d)>{{ Learn::day($d) }}</option>@endforeach</select></label>
            <label class="fld" data-for="once"><span>{{ __('Date') }}</span><input type="date" name="on_day" value="{{ old('on_day', $c->on_day?->toDateString() ?? (Calendar::day(request('on'))?->toDateString())) }}"></label></div>
        <div class="two-of"><label class="fld"><span>{{ __('Begins') }}</span><input type="time" name="starts_at" value="{{ old('starts_at', $c->starts_at) }}" required></label><label class="fld"><span>{{ __('Ends') }}</span><input type="time" name="ends_at" value="{{ old('ends_at', $c->ends_at) }}" required></label></div>
        <label class="fld"><span>{{ __('Room') }}</span><input name="room" value="{{ old('room', $c->room) }}" maxlength="100"></label>
        <label class="fld"><span>{{ __('Link, for an online class') }}</span><input name="link" value="{{ old('link', $c->link) }}" placeholder="https://meet.google.com/…" maxlength="500">@if ($day && $c->exists && $c->links()->whereDate('day', $day)->exists())<small>{{ __('On this day the teacher has given another link. A change here is for every week, that day too.') }}</small>@endif</label>
    </div>
    <footer><button class="btn">{{ $c->exists ? __('Save') : __('Add the class') }}</button>@if ($c->exists)<button class="btn line danger" form="drop">{{ __('Delete from the routine') }}</button>@endif</footer>
</form>
