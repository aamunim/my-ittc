{{-- A leave to be given or changed. --}}
@php use App\Support\Local; $chosen = (int) old('student_id', $leave->student_id); $s = $leave->student; @endphp
<header>@if ($s)@include('staff.lms.face', ['name' => $s->name, 'id' => $s->id])@endif<div><h2>{{ $leave->exists ? __('Leave') : __('New leave') }}</h2><small>{{ $s ? $s->name.', '.__('Roll :code', ['code' => Local::digits($s->code)]) : __('Being absent on these days does not lower the attendance.') }}</small></div></header>
@if ($leave->exists)<form id="drop" method="post" action="{{ route('staff.lms.leave.delete', $leave) }}" data-ask="{{ __('Delete this leave?') }}">@csrf @method('DELETE')</form>@endif
<form method="post" action="{{ route('staff.lms.leave', array_filter([$leave->id])) }}" data-send="stay">@csrf
    <div class="in">
        @if ($s)<input type="hidden" name="student_id" value="{{ $s->id }}">
        @else<label class="fld"><span>{{ __('Trainee') }}</span><select name="student_id" required><option value="">{{ __('Choose') }}</option>@foreach ($students->groupBy(fn ($x) => $x->batch?->label() ?? __('No batch')) as $label => $group)<optgroup label="{{ $label }}">@foreach ($group as $x)<option value="{{ $x->id }}" @selected($chosen === $x->id)>{{ Local::digits($x->code) }}, {{ $x->name }}</option>@endforeach</optgroup>@endforeach</select></label>@endif
        <div class="two-of"><label class="fld"><span>{{ __('First day') }}</span><input type="date" name="from_day" value="{{ old('from_day', ($leave->from_day ?? today())->toDateString()) }}" required></label><label class="fld"><span>{{ __('Last day') }}</span><input type="date" name="to_day" value="{{ old('to_day', $leave->to_day?->toDateString()) }}"><small>{{ __('Empty: one day only') }}</small></label></div>
        <label class="fld"><span>{{ __('Reason') }}</span><input name="why" value="{{ old('why', $leave->why) }}" maxlength="300" required placeholder="{{ __('For example: illness, application received') }}"></label>
        <p class="muted">{{ __('Days already past count too. Only the office sees the reason.') }}</p>
    </div>
    <footer><button class="btn">{{ $leave->exists ? __('Save') : __('Approve the leave') }}</button>@if ($leave->exists)<button class="btn line danger" form="drop">{{ __('Delete') }}</button>@endif</footer>
</form>
