{{-- The calls and notes about a trainee ($s), and their leaves. --}}
@php use App\Models\Learn\Contact; use App\Support\Local; $next = $s->contacts->firstWhere('kind', 'call'); @endphp
@if ($next?->again_on)<p class="whys"><em class="tag {{ $next->isDue() ? 'r' : 'y' }}">{{ __('Call again on :day', ['day' => Local::date($next->again_on)]) }}</em></p>@endif
<form class="care" method="post" action="{{ route('staff.lms.contact', $s) }}" data-send="stay">@csrf
    <div class="in">
        <fieldset class="fld"><legend>{{ __('What to write down') }}</legend><div class="seg"><label><input type="radio" name="kind" value="call" @checked(old('kind', 'call') === 'call')>{{ __('A phone call') }}</label><label><input type="radio" name="kind" value="note" @checked(old('kind') === 'note')>{{ __('A note') }}</label></div></fieldset>
        <label class="fld calls"><span>{{ __('Who answered') }}</span><select name="spoke">@foreach (Contact::spoke() as $key => $name)<option value="{{ $key }}" @selected(old('spoke') === $key)>{{ $name }}</option>@endforeach</select></label>
        <label class="fld"><span>{{ __('What was said, or the note') }}</span><textarea name="body" rows="3" maxlength="2000">{{ old('body') }}</textarea></label>
        <label class="fld calls"><span>{{ __('Call again on (optional)') }}</span><input type="date" name="again_on" min="{{ today()->toDateString() }}" value="{{ old('again_on') }}"></label>
        <button class="btn">{{ __('Save') }}</button>
        <p class="muted">{{ __('Only staff see these. The trainee and the teachers never do.') }}</p>
    </div>
</form>
@if ($s->contacts->isNotEmpty())<h3>{{ __('Calls and notes') }}</h3>
    <ul class="rows">@foreach ($s->contacts as $c)<li><span><b>{{ $c->said() }}</b>@if ($c->body)<span class="pre">{{ $c->body }}</span>@endif @if ($c->again_on)<small>{{ __('Call again on :day', ['day' => Local::date($c->again_on)]) }}</small>@endif</span><form method="post" action="{{ route('staff.lms.contact.delete', $c) }}" data-ask="{{ __('Delete this for good?') }}">@csrf @method('DELETE')<button class="ib" aria-label="{{ __('Delete') }}"><x-icon name="bin"/></button></form></li>@endforeach</ul>@endif
<h3>{{ __('Approved leave') }}</h3>
@if ($s->leaves->isEmpty())<p class="muted">{{ __('None so far.') }}</p>@else<ul class="rows">@foreach ($s->leaves as $l)<li><span><b>{{ $l->days() }}</b><small>{{ $l->why }}, {{ $l->who }}</small></span><a class="btn line" href="{{ route('staff.lms.leave', $l) }}" data-pane>{{ __('Change') }}</a></li>@endforeach</ul>@endif
<p><a class="btn line" href="{{ route('staff.lms.leave', ['student' => $s->id]) }}" data-pane><x-icon name="plus"/>{{ __('Give leave') }}</a></p>
