@php $to = App\Support\Local::bangla() ? 'en' : 'bn'; @endphp
<form method="post" action="{{ route('staff.language') }}" class="tongue">@csrf<button class="btn line" name="to" value="{{ $to }}" lang="{{ $to }}">{{ $to === 'bn' ? 'বাংলা' : 'English' }}</button></form>
