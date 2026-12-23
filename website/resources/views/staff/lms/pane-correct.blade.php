{{-- A roll call to be corrected by the office. --}}
@php use App\Models\Learn\{ClassTime, RollCall}; use App\Support\{Learn, Local}; $seen = $call->seen(); @endphp
<header>@include('staff.lms.face', ['colourOf' => $call->subject])<div><h2>{{ __('Correct the attendance') }}</h2><small>{{ $call->subject->t('name') }}, {{ Learn::day($call->day) }}, {{ Local::date($call->day) }}, {{ ClassTime::time($call->starts_at) }}</small></div></header>
<form method="post" action="{{ route('staff.lms.call', $call) }}" data-send="stay">@csrf @method('PUT')
    <div class="in">
        <label class="fld"><span>{{ __('Why it is corrected') }}</span><input name="why" value="{{ old('why') }}" maxlength="300" required placeholder="{{ __('For example: was present, marked absent by mistake') }}"><small>{{ __('Your name and the reason stay with the roll call.') }}</small></label>
        <ul class="people">@foreach ($call->students as $s)@php $state = $s->pivot->state; @endphp<li>@include('staff.lms.face', ['name' => $s->name, 'id' => $s->id])<span><b>{{ $s->name }}</b><small>{{ __('Roll :code', ['code' => Local::digits($s->code)]) }}@if ($seen[$s->id] === 'v'), {{ __('On leave') }}@endif</small></span><input type="hidden" name="was[{{ $s->id }}]" value="{{ $state }}"><select name="state[{{ $s->id }}]" aria-label="{{ $s->name }}">@foreach (RollCall::states() as $key => $name)<option value="{{ $key }}" @selected(old("state.$s->id", $state) === $key)>{{ $name }}</option>@endforeach</select></li>@endforeach</ul>
    </div>
    <footer><button class="btn">{{ __('Save the correction') }}</button><a class="btn line" href="{{ route('staff.lms.call', $call) }}" data-pane>{{ __('Back') }}</a></footer>
</form>
